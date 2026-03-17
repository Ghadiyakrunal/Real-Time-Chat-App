import { NextResponse } from 'next/server';
import clientPromise from '@/lib/mongodb';
import { hashPassword, generateToken } from '@/lib/auth';

export async function POST(request) {
    try {
        const { username, email, password } = await request.json();

        const client = await clientPromise;
        const db = client.db('chatapp');

        const existingUser = await db.collection('users').findOne({
            $or: [{ username }, { email }]
        });

        if (existingUser) {
            return NextResponse.json(
                { error: 'User already exists' },
                { status: 400 }
            );
        }

        const hashedPassword = await hashPassword(password);

        const result = await db.collection('users').insertOne({
            username,
            email,
            password: hashedPassword,
            createdAt: new Date()
        });

        const token = generateToken(result.insertedId.toString());

        return NextResponse.json({
            success: true,
            token,
            user: {
                id: result.insertedId.toString(),
                username,
                email
            }
        });
    } catch (error) {
        return NextResponse.json(
            { error: error.message },
            { status: 500 }
        );
    }
}

