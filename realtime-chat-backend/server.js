const { createServer } = require('http');
const { parse } = require('url');
const express = require('express');
const { WebSocketServer } = require('ws');
const { MongoClient, ObjectId } = require('mongodb');

const port = 4000;
const hostname = '0.0.0.0';

const app = express();
app.use(express.json());

const MONGO_URI = process.env.MONGO_URI || 'mongodb://192.168.0.73:27017';
const DB_NAME = 'chatapp';

let db, users, messages, friendships;
// Change: Store multiple connections per user
const userConnections = new Map(); // userId -> Set of WebSocket connections

// MongoDB Connection
MongoClient.connect(MONGO_URI)
    .then(client => {
        console.log('✅ MongoDB Connected');
        db = client.db(DB_NAME);
        users = db.collection('users');
        messages = db.collection('messages');
        friendships = db.collection('friendships');

        users.createIndex({ username: 1 }, { unique: true });
        messages.createIndex({ conversationId: 1, timestamp: -1 });
    })
    .catch(err => console.error('❌ MongoDB Error:', err));

// Basic routes
app.get('/', (req, res) => {
    res.json({ status: 'Server running' });
});

app.get('/health', (req, res) => {
    res.json({ status: 'OK', db: db ? 'connected' : 'disconnected' });
});

const server = createServer(app);
const wss = new WebSocketServer({ server });

wss.on('connection', (ws) => {
    console.log('🔌 New WebSocket connection');

    ws.isAlive = true;
    ws.on('pong', () => {
        ws.isAlive = true;
    });

    ws.on('message', async (data) => {
        try {
            const msg = JSON.parse(data.toString());
            switch (msg.type) {
                case 'auth':
                    ws.userId = msg.userId;
                    ws.username = msg.username;

                    // Add this connection to user's connection set
                    if (!userConnections.has(msg.userId)) {
                        userConnections.set(msg.userId, new Set());
                    }
                    userConnections.get(msg.userId).add(ws);
                    console.log(`✅ User ${msg.username} authenticated (Total tabs: ${userConnections.get(msg.userId).size})`);
                    broadcastOnlineStatus();
                    break;
                case 'typingSync':
                    // Show typing indicator for this receiver in other tabs
                    if (selectedFriend?._id === data.receiverId) {
                        setTyping(data.isTyping ? 'You' : null);
                    }
                    break;
                case 'message':
                    await handleMessage(ws, msg);
                    break;

                case 'typing':
                    handleTyping(ws, msg);
                    break;

                case 'getFriends':
                    await sendFriendsList(ws);
                    break;

                case 'getMessages':
                    await sendMessages(ws, msg.friendId);
                    break;
            }
        } catch (error) {
            console.error('WebSocket Error:', error);
        }
    });

    ws.on('close', () => {
        if (ws.userId) {
            const connections = userConnections.get(ws.userId);
            if (connections) {
                connections.delete(ws);
                if (connections.size === 0) {
                    userConnections.delete(ws.userId);
                }
                console.log(`❌ User ${ws.username} disconnected (Remaining tabs: ${connections.size})`);
            }
            broadcastOnlineStatus();
        }
    });

    ws.on('error', (error) => {
        console.error('WebSocket error:', error);
    });
});

// Heartbeat to detect broken connections
const heartbeat = setInterval(() => {
    wss.clients.forEach((ws) => {
        if (!ws.isAlive) {
            return ws.terminate();
        }
        ws.isAlive = false;
        ws.ping();
    });
}, 30000);

wss.on('close', () => {
    clearInterval(heartbeat);
});

async function handleMessage(ws, msg) {
    const messageDoc = {
        senderId: ws.userId,
        senderUsername: ws.username,
        receiverId: msg.receiverId,
        message: msg.message,
        conversationId: msg.conversationId,
        timestamp: new Date(),
        read: false
    };

    const result = await messages.insertOne(messageDoc);
    messageDoc._id = result.insertedId;

    // Send to ALL tabs of receiver
    const receiverConnections = userConnections.get(msg.receiverId);
    if (receiverConnections) {
        receiverConnections.forEach((receiverWs) => {
            if (receiverWs.readyState === 1) {
                receiverWs.send(JSON.stringify({ type: 'message', message: messageDoc }));
            }
        });
    }

    // Send to ALL tabs of sender (for sync across tabs)
    const senderConnections = userConnections.get(ws.userId);
    if (senderConnections) {
        senderConnections.forEach((senderWs) => {
            if (senderWs.readyState === 1) {
                senderWs.send(JSON.stringify({ type: 'message', message: messageDoc }));
            }
        });
    }
}

function handleTyping(ws, msg) {
    // Send typing status to ALL tabs of receiver
    const receiverConnections = userConnections.get(msg.receiverId);
    if (receiverConnections) {
        receiverConnections.forEach((receiverWs) => {
            if (receiverWs.readyState === 1) {
                receiverWs.send(JSON.stringify({
                    type: 'typing',
                    senderId: ws.userId,
                    senderUsername: ws.username,
                    isTyping: msg.isTyping
                }));
            }
        });
    }
}

async function sendFriendsList(ws) {
    const friendList = await friendships.find({ userId: ws.userId }).toArray();
    const friendIds = friendList.map(f => new ObjectId(f.friendId));

    const friends = await users.find({ _id: { $in: friendIds } })
        .project({ password: 0 }).toArray();

    const friendsWithData = await Promise.all(friends.map(async (friend) => {
        const convId = getConversationId(ws.userId, friend._id.toString());
        const lastMsg = await messages.findOne(
            { conversationId: convId },
            { sort: { timestamp: -1 } }
        );

        const unreadCount = await messages.countDocuments({
            conversationId: convId,
            receiverId: ws.userId,
            read: false
        });

        return {
            ...friend,
            _id: friend._id.toString(),
            isOnline: userConnections.has(friend._id.toString()),
            lastMessage: lastMsg,
            unreadCount
        };
    }));

    ws.send(JSON.stringify({ type: 'friends', friends: friendsWithData }));
}

async function sendMessages(ws, friendId) {
    const conversationId = getConversationId(ws.userId, friendId);
    const messageList = await messages.find({ conversationId })
        .sort({ timestamp: -1 })
        .limit(100)
        .toArray();

    await messages.updateMany(
        { conversationId, receiverId: ws.userId, read: false },
        { $set: { read: true } }
    );

    const response = JSON.stringify({
        type: 'messages',
        messages: messageList.reverse(),
        friendId
    });

    // Send messages to ALL tabs of this user
    const userConns = userConnections.get(ws.userId);
    if (userConns) {
        userConns.forEach((conn) => {
            if (conn.readyState === 1) {
                conn.send(response);
            }
        });
    }
}

function broadcastOnlineStatus() {
    const onlineUserIds = Array.from(userConnections.keys());
    const statusMsg = JSON.stringify({ type: 'onlineStatus', onlineUsers: onlineUserIds });

    userConnections.forEach((connections, userId) => {
        connections.forEach((client) => {
            if (client.readyState === 1) {
                client.send(statusMsg);
            }
        });
    });
}

function getConversationId(userId1, userId2) {
    return [userId1, userId2].sort().join('_');
}

server.listen(port, hostname, (err) => {
    if (err) throw err;
    console.log(`🚀 Server running on http://${hostname}:${port}`);
    console.log(`🔌 WebSocket ready on ws://${hostname}:${port}/api/ws`);
});

process.on('SIGTERM', () => {
    console.log('SIGTERM received, closing server...');
    server.close(() => {
        console.log('Server closed');
        process.exit(0);
    });
});