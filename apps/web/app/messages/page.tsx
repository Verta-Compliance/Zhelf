import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Text } from '@fluentui/react-text';
import { MessageCircle } from 'lucide-react';
import { createSupabaseServerClient } from '../../src/lib/supabase/server';
import { getMessages } from '../../src/server/database';

export const dynamic = 'force-dynamic';

export default async function MessagesPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/auth');
  }

  const threads = await getMessages(user.id);

  return (
    <main className='container'>
      <header className='mb-8 border-b border-[#dde3dc] pb-5'>
        <p className='mb-2 text-xs font-bold uppercase text-[#526c19]'>
          Your conversations
        </p>
        <h1 className='text-3xl font-bold text-[#1d211e]'>Messages</h1>
      </header>

      {threads.length === 0 ? (
        <div className='grid justify-items-start gap-3 py-8'>
          <MessageCircle
            className='size-6 text-[#526c19]'
            aria-hidden='true'
          />
          <h2 className='text-lg font-semibold'>No messages yet</h2>
          <p className='muted'>
            When you start a conversation, it will appear here.
          </p>
          <Link
            href='/#listings'
            className='mt-2 inline-flex min-h-11 items-center rounded-md bg-[#c8ec55] px-4 text-sm font-semibold text-[#18201f]'
          >
            Explore listings
          </Link>
        </div>
      ) : (
        <div className='message-list'>
          {threads.map((thread) => (
            <Link
              href={`/messages/${thread.id}`}
              key={thread.id}
              className='message-list-item'
            >
              <img
                src={
                  thread.userAvatar ||
                  'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=200&q=80'
                }
                alt=''
              />
              <div className='message-list-copy'>
                <Text weight='semibold'>{thread.userName}</Text>
                <Text className='muted'>{thread.lastMessage}</Text>
                {thread.unread ? (
                  <span className='text-xs font-semibold text-[#526c19]'>
                    {thread.unread} unread
                  </span>
                ) : null}
              </div>
              <Text className='muted message-list-date'>
                {new Date(thread.updatedAt).toLocaleDateString()}
              </Text>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
