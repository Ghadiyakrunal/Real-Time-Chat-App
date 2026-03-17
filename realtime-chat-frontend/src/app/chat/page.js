
'use client';

import { useState, useEffect, useRef } from 'react';
import { Send, User, Circle, Search, UserPlus, LogOut } from 'lucide-react';

export default function ChatPage() {
    const [isAuthenticated, setIsAuthenticated] = useState(false);
    const [isLogin, setIsLogin] = useState(true);
    const [username, setUsername] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [token, setToken] = useState('');
    const [currentUser, setCurrentUser] = useState(null);

    const [friends, setFriends] = useState([]);
    const [selectedFriend, setSelectedFriend] = useState(null);
    const [messages, setMessages] = useState([]);
    const [messageText, setMessageText] = useState('');
    const [searchQuery, setSearchQuery] = useState('');
    const [searchResults, setSearchResults] = useState([]);
    const [showSearch, setShowSearch] = useState(false);
    const [typing, setTyping] = useState(null);
    console.log({ typing })
    const ws = useRef(null);
    const messagesEndRef = useRef(null);
    const typingTimeout = useRef(null);

    useEffect(() => {
        const savedToken = localStorage.getItem('chatToken');
        const savedUser = localStorage.getItem('chatUser');

        if (savedToken && savedUser) {
            setToken(savedToken);
            setCurrentUser(JSON.parse(savedUser));
            connectWebSocket(JSON.parse(savedUser));
        }
    }, []);

    const connectWebSocket = (user) => {
        const wsUrl = `ws://192.168.0.73:4000/api/ws`;
        ws.current = new WebSocket(wsUrl);
        ws.current.onopen = () => {
            console.log('✅ WebSocket Connected');
            ws.current.send(JSON.stringify({
                type: 'auth',
                userId: user.id,
                username: user.username
            }));
            setIsAuthenticated(true);
            ws.current.send(JSON.stringify({ type: 'getFriends' }));
        };

        ws.current.onmessage = (event) => {
            const data = JSON.parse(event.data);
            switch (data.type) {
                case 'friends':
                    setFriends(data.friends);
                    break;
                case 'messages':
                    setMessages(data.messages);
                    break;
                case 'message':
                    setMessages(prev => [...prev, data.message]);
                    ws.current.send(JSON.stringify({ type: 'getFriends' }));
                    break;
                case 'typing':
                    if (selectedFriend?._id === data.senderId) {
                        console.log("typing=================>", data.isTyping)
                        setTyping(data.isTyping ? data.senderUsername : null);
                    }
                    break;
                case 'onlineStatus':
                    setFriends(prev => prev.map(f => ({
                        ...f,
                        isOnline: data.onlineUsers.includes(f._id)
                    })));
                    break;
            }
        };

        ws.current.onerror = (error) => {
            console.error('❌ WebSocket Error:', error);
        };

        ws.current.onclose = () => {
            console.log('🔌 WebSocket Disconnected');
            setTimeout(() => connectWebSocket(user), 4444);
        };
    };

    const handleAuth = async () => {
        try {
            const endpoint = isLogin ? '/api/auth/login' : '/api/auth/register';
            const body = isLogin
                ? { username, password }
                : { username, email, password };

            const response = await fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body)
            });

            const data = await response.json();

            if (data.success) {
                localStorage.setItem('chatToken', data.token);
                localStorage.setItem('chatUser', JSON.stringify(data.user));
                setToken(data.token);
                setCurrentUser(data.user);
                connectWebSocket(data.user);
            } else {
                alert(data.error || 'Authentication failed');
            }
        } catch (error) {
            alert('Error: ' + error.message);
        }
    };

    const handleLogout = () => {
        localStorage.removeItem('chatToken');
        localStorage.removeItem('chatUser');
        ws.current?.close();
        setIsAuthenticated(false);
        setCurrentUser(null);
        setToken('');
    };

    const handleSelectFriend = (friend) => {
        setSelectedFriend(friend);
        ws.current.send(JSON.stringify({
            type: 'getMessages',
            friendId: friend._id
        }));
        setMessages([]);
    };

    const handleSendMessage = () => {
        if (messageText.trim() && selectedFriend) {
            const conversationId = getConversationId(currentUser.id, selectedFriend._id);

            ws.current.send(JSON.stringify({
                type: 'message',
                receiverId: selectedFriend._id,
                message: messageText,
                conversationId: conversationId
            }));

            setMessageText('');
            stopTyping();
        }
    };

    const handleTyping = () => {
        if (selectedFriend) {
            ws.current.send(JSON.stringify({
                type: 'typing',
                receiverId: selectedFriend._id,
                isTyping: true
            }));

            clearTimeout(typingTimeout.current);
            typingTimeout.current = setTimeout(stopTyping, 2000);
        }
    };

    const stopTyping = () => {
        if (selectedFriend) {
            ws.current.send(JSON.stringify({
                type: 'typing',
                receiverId: selectedFriend._id,
                isTyping: false
            }));
        }
    };

    const handleSearch = async () => {
        if (searchQuery.trim()) {
            try {
                const response = await fetch(`/api/users/search?q=${searchQuery}`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                const data = await response.json();
                setSearchResults(data.users);
            } catch (error) {
                console.error('Search error:', error);
            }
        }
    };

    const handleAddFriend = async (friendId) => {
        try {
            const response = await fetch('/api/friends/add', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ friendId })
            });

            if (response.ok) {
                ws.current.send(JSON.stringify({ type: 'getFriends' }));
                setShowSearch(false);
                setSearchQuery('');
                setSearchResults([]);
            }
        } catch (error) {
            console.error('Add friend error:', error);
        }
    };

    const getConversationId = (userId1, userId2) => {
        return [userId1, userId2].sort().join('_');
    };

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages]);

    if (!isAuthenticated) {
        return (
            <div className="min-h-screen bg-gradient-to-br from-teal-50 to-teal-100 flex items-center justify-center p-4">
                <div className="bg-white rounded-2xl shadow-2xl p-8 w-full max-w-md">
                    <div className="flex justify-center mb-6">
                        <div className="bg-teal-500 rounded-full p-4">
                            <User className="w-12 h-12 text-white" />
                        </div>
                    </div>
                    <h1 className="text-3xl font-bold text-center text-gray-800 mb-2">
                        Chat App - Real-time Messaging
                    </h1>
                    <p className="text-center text-gray-600 mb-6">
                        {isLogin ? 'Login to your account' : 'Register an account'}
                    </p>

                    <div className="space-y-4">
                        <input
                            type="text"
                            value={username}
                            onChange={(e) => setUsername(e.target.value)}
                            placeholder="Username"
                            className="w-full px-4 py-3 border-2 border-gray-300 rounded-lg focus:border-teal-500 focus:outline-none"
                        />

                        {!isLogin && (
                            <input
                                type="email"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                placeholder="Email"
                                className="w-full px-4 py-3 border-2 border-gray-300 rounded-lg focus:border-teal-500 focus:outline-none"
                            />
                        )}

                        <input
                            type="password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            onKeyPress={(e) => e.key === 'Enter' && handleAuth()}
                            placeholder="Password"
                            className="w-full px-4 py-3 border-2 border-gray-300 rounded-lg focus:border-teal-500 focus:outline-none"
                        />

                        <button
                            onClick={handleAuth}
                            className="w-full bg-teal-500 text-white py-3 rounded-lg font-semibold hover:bg-teal-600 transition-colors"
                        >
                            {isLogin ? 'Login' : 'Register'}
                        </button>

                        <button
                            onClick={() => setIsLogin(!isLogin)}
                            className="w-full text-teal-600 hover:text-teal-700"
                        >
                            {isLogin ? 'Create account ' : 'Already have account ? Login here'}
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-gray-100 flex">
            {/* Sidebar */}
            <div className="w-80 bg-white border-r border-gray-200 flex flex-col">
                <div className="bg-teal-600 p-4 text-white">
                    <div className="flex items-center justify-between mb-4">
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 bg-teal-700 rounded-full flex items-center justify-center font-semibold">
                                {currentUser?.username[0].toUpperCase()}
                            </div>
                            <div>
                                <h2 className="text-lg font-semibold">{currentUser?.username}</h2>
                                <p className="text-xs text-teal-100">Online</p>
                            </div>
                        </div>
                        <button
                            onClick={handleLogout}
                            className="p-2 hover:bg-teal-700 rounded-full"
                            title="Logout"
                        >
                            <LogOut className="w-5 h-5" />
                        </button>
                    </div>

                    <div className="flex items-center gap-2">
                        <h3 className="text-lg font-semibold flex-1">Chats</h3>
                        <button
                            onClick={() => setShowSearch(!showSearch)}
                            className="p-2 hover:bg-teal-700 rounded-full"
                            title="Add Friend"
                        >
                            <UserPlus className="w-5 h-5" />
                        </button>
                    </div>

                    {showSearch && (
                        <div className="mt-3 space-y-2">
                            <div className="flex gap-2">
                                <input
                                    type="text"
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    onKeyPress={(e) => e.key === 'Enter' && handleSearch()}
                                    placeholder="User name..."
                                    className="flex-1 px-3 py-2 rounded text-gray-800 text-sm"
                                />
                                <button
                                    onClick={handleSearch}
                                    className="px-3 py-2 bg-teal-700 rounded hover:bg-teal-800"
                                >
                                    <Search className="w-4 h-4" />
                                </button>
                            </div>

                            {searchResults.length > 0 && (
                                <div className="bg-white text-gray-800 rounded max-h-40 overflow-y-auto">
                                    {searchResults.map(user => (
                                        <div key={user._id} className="p-2 flex items-center justify-between hover:bg-gray-100 text-sm">
                                            <span className="font-medium">{user.username}</span>
                                            <button
                                                onClick={() => handleAddFriend(user._id)}
                                                className="text-teal-600 hover:text-teal-700 font-semibold"
                                            >
                                                Add
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                </div>

                <div className="flex-1 overflow-y-auto">
                    {friends.length === 0 && (
                        <div className="p-4 text-center text-gray-500">
                            <p className="mb-2">No friends found</p>
                            <p className="text-sm">+ Add friends by pressing the button</p>
                        </div>
                    )}
                    {friends.map((friend) => (
                        <div
                            key={friend._id}
                            onClick={() => handleSelectFriend(friend)}
                            className={`p-4 border-b border-gray-200 hover:bg-gray-50 cursor-pointer flex items-center gap-3 ${selectedFriend?._id === friend._id ? 'bg-teal-50' : ''
                                }`}
                        >
                            <div className="relative">
                                <div className="w-12 h-12 bg-teal-500 rounded-full flex items-center justify-center text-white font-semibold">
                                    {friend.username[0].toUpperCase()}
                                </div>
                                {friend.isOnline && (
                                    <Circle className="w-3 h-3 fill-green-500 text-green-500 absolute bottom-0 right-0" />
                                )}
                            </div>
                            <div className="flex-1 min-w-0">
                                <div className="flex justify-between items-start">
                                    <p className="font-semibold text-gray-800 truncate">
                                        {friend.username}
                                    </p>
                                    {friend.lastMessage && (
                                        <span className="text-xs text-gray-500 ml-2">
                                            {new Date(friend.lastMessage.timestamp).toLocaleTimeString('en-US', {
                                                hour: '2-digit',
                                                minute: '2-digit'
                                            })}
                                        </span>
                                    )}
                                </div>
                                <div className="flex justify-between items-center gap-2">
                                    <p className="text-sm text-gray-500 truncate">
                                        {friend.lastMessage?.message || 'No message'}
                                    </p>
                                    {friend.unreadCount > 0 && (
                                        <span className="bg-teal-500 text-white text-xs rounded-full px-2 py-0.5 font-semibold">
                                            {friend.unreadCount}
                                        </span>
                                    )}
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            {/* Chat Area */}
            <div className="flex-1 flex flex-col">
                {selectedFriend ? (
                    <>
                        <div className="bg-teal-600 text-white p-4 flex items-center gap-3 shadow-md">
                            <div className="relative">
                                <div className="w-10 h-10 bg-teal-700 rounded-full flex items-center justify-center font-semibold">
                                    {selectedFriend.username[0].toUpperCase()}
                                </div>
                                {selectedFriend.isOnline && (
                                    <Circle className="w-3 h-3 fill-green-400 text-green-400 absolute bottom-0 right-0" />
                                )}
                            </div>
                            <div className="flex-1">
                                <h2 className="font-semibold text-lg">{selectedFriend.username}</h2>
                                <p className="text-xs text-teal-100">
                                    {selectedFriend.isOnline ? 'Online' : 'Offline'}
                                </p>
                            </div>
                        </div>

                        <div className="flex-1 overflow-y-auto p-4 bg-[#e5ddd5]">
                            {messages.length === 0 && (
                                <div className="text-center text-gray-500 mt-10">
                                    <p className="text-lg">no messages</p>
                                    <p className="text-sm mt-2">Chat with your friends</p>
                                </div>
                            )}
                            {messages.map((msg, idx) => {
                                const isSelf = msg.senderId === currentUser?.id;
                                return (
                                    <div
                                        key={idx}
                                        className={`flex mb-4 ${isSelf ? 'justify-end' : 'justify-start'}`}
                                    >
                                        <div
                                            className={`max-w-xs md:max-w-md px-4 py-2 rounded-lg shadow ${isSelf
                                                ? 'bg-teal-500 text-white rounded-br-none'
                                                : 'bg-white text-gray-800 rounded-bl-none'
                                                }`}
                                        >
                                            <p className="break-words">{msg.message}</p>
                                            <p className={`text-xs mt-1 ${isSelf ? 'text-teal-100' : 'text-gray-500'}`}>
                                                {new Date(msg.timestamp).toLocaleTimeString('en-US', {
                                                    hour: '2-digit',
                                                    minute: '2-digit'
                                                })}
                                            </p>
                                        </div>
                                    </div>
                                );
                            })}
                            {typing && (
                                <div className="text-sm text-gray-600 italic mb-2">
                                    {typing} is typing...
                                </div>
                            )}
                            <div ref={messagesEndRef} />
                        </div>

                        <div className="bg-gray-100 p-4 border-t border-gray-200">
                            <div className="flex gap-2">
                                <input
                                    type="text"
                                    value={messageText}
                                    onChange={(e) => {
                                        setMessageText(e.target.value);
                                        handleTyping();
                                    }}
                                    onKeyPress={(e) => e.key === 'Enter' && handleSendMessage()}
                                    placeholder="Message..."
                                    className="flex-1 px-4 py-3 rounded-full border border-gray-300 focus:outline-none focus:border-teal-500"
                                />
                                <button
                                    onClick={handleSendMessage}
                                    className="bg-teal-500 text-white p-3 rounded-full hover:bg-teal-600 transition-colors"
                                >
                                    <Send className="w-6 h-6" />
                                </button>
                            </div>
                        </div>
                    </>
                ) : (
                    <div className="flex-1 flex items-center justify-center bg-[#e5ddd5]">
                        <div className="text-center text-gray-500">
                            <div className="w-32 h-32 mx-auto mb-4 bg-teal-100 rounded-full flex items-center justify-center">
                                <User className="w-16 h-16 text-teal-500" />
                            </div>
                            <p className="text-xl font-semibold mb-2">Chat App</p>
                            <p className="text-sm">Select a friend to start chatting</p>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

