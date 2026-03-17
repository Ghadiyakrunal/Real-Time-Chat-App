
import { NextResponse } from 'next/server';
import clientPromise from '@/lib/mongodb';
import { verifyToken } from '@/lib/auth';

export async function POST(request) {
    try {
        const token = request.headers.get('authorization')?.split(' ')[1];
        const decoded = verifyToken(token);

        if (!decoded) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { friendId } = await request.json();

        const client = await clientPromise;
        const db = client.db('chatapp');

        const existing = await db.collection('friendships').findOne({
            userId: decoded.userId,
            friendId: friendId
        });

        if (existing) {
            return NextResponse.json({ error: 'Already friends' }, { status: 400 });
        }

        await db.collection('friendships').insertMany([
            { userId: decoded.userId, friendId: friendId, createdAt: new Date() },
            { userId: friendId, friendId: decoded.userId, createdAt: new Date() }
        ]);

        return NextResponse.json({ success: true });
    } catch (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}