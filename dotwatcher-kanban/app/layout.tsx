import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata={title:'DotWatcher',description:'Kanban task status and progress.',icons:{icon:'/favicon.svg',shortcut:'/favicon.svg'}};
export default function RootLayout({children}:Readonly<{children:React.ReactNode}>){return <html lang="en" className="light"><body>{children}</body></html>}
