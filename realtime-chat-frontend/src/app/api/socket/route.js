import { WebSocketServer } from "ws";
import { dbConnect } from "@/lib/mongodb";
import Message from "@/models/Message";
import jwt from "jsonwebtoken";

let wss;

const SECRET = process.env.JWT_SECRET || "supersecret";
const clients = new Map();

export async function GET(req) {
    if (!wss) {
        wss = new WebSocketServer({ noServer: true });

        req.socket.server.on("upgrade", (request, socket, head) => {
            if (request.url.startsWith("/api/socket")) {
                wss.handleUpgrade(request, socket, head, (ws) => wss.emit("connection", ws, request));
            }
        });

        wss.on("connection", async (ws, req) => {
            // 1) authenticate user using query token
            const url = new URL(req.url, `http://${req.headers.host}`);
            const token = url.searchParams.get("token");
            if (!token) return ws.close();

            try {
                const { username } = jwt.verify(token, SECRET);
                ws.username = username;
                clients.set(username, ws);
                console.log("🟢", username, "connected");

                await dbConnect();
            } catch {
                return ws.close();
            }

            ws.on("message", async (raw) => {
                const data = JSON.parse(raw);
                if (data.type === "message") {
                    const { receiver, text } = data;
                    const msg = await Message.create({ sender: ws.username, receiver, text });

                    // send to receiver if online
                    const recvWs = clients.get(receiver);
                    if (recvWs && recvWs.readyState === recvWs.OPEN) recvWs.send(JSON.stringify(msg));

                    // echo to sender
                    ws.send(JSON.stringify(msg));
                }
            });

            ws.on("close", () => {
                clients.delete(ws.username);
                console.log("🔴", ws.username, "disconnected");
            });
        });
    }
    return new Response("WebSocket server running");
}
