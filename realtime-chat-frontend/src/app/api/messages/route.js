import { dbConnect } from "@/lib/mongodb";
import Message from "@/models/Message";

export async function GET() {
    await dbConnect();
    const messages = await Message.find().sort({ createdAt: 1 });
    return Response.json(messages);
}

export async function POST(req) {
    await dbConnect();
    const data = await req.json();
    const msg = await Message.create(data);
    return Response.json(msg);
}
