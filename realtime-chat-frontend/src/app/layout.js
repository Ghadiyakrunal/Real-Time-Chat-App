// app/layout.js
import './globals.css'

export const metadata = {
  title: 'Chat App - Real-time Messaging',
  description: 'WhatsApp-like chat application',
}

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="antialiased">
        {children}
      </body>
    </html>
  )
}