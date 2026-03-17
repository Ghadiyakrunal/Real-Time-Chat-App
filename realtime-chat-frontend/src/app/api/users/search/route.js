
import { NextResponse } from 'next/server';
import clientPromise from '@/lib/mongodb';
import { verifyToken } from '@/lib/auth';
import { ObjectId } from 'mongodb';

export async function GET(request) {
    try {
        const token = request.headers.get('authorization')?.split(' ')[1];
        const decoded = verifyToken(token);

        if (!decoded) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { searchParams } = new URL(request.url);
        const query = searchParams.get('q');

        const client = await clientPromise;
        const db = client.db('chatapp');

        const users = await db.collection('users').find({
            username: { $regex: query, $options: 'i' },
            _id: { $ne: new ObjectId(decoded.userId) }
        }).project({ password: 0 }).limit(10).toArray();

        return NextResponse.json({ users });
    } catch (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
