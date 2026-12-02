'use client';

import { useState } from 'react';

export default function BlockUserButton({ userId, userName }: { userId: string; userName: string }) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');

  async function blockUser() {
    if (!window.confirm(`Block ${userName}? You will not be able to exchange messages or offers.`)) return;
    setBusy(true);
    const response = await fetch('/api/blocks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ blockedId: userId }),
    });
    setFeedback(response.ok ? 'User blocked.' : 'The user could not be blocked.');
    setBusy(false);
  }

  return (
    <div>
      <button type='button' onClick={blockUser} disabled={busy} className='text-xs font-semibold text-slate-500 underline decoration-slate-300 underline-offset-4 hover:text-[#18201f] disabled:opacity-50'>Block this user</button>
      {feedback ? <p role='status' className='mt-1 text-xs text-slate-500'>{feedback}</p> : null}
    </div>
  );
}
