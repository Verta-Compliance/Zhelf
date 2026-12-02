'use client';

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className='mx-auto flex min-h-[50vh] max-w-7xl flex-col items-start justify-center px-5 py-16'>
      <p className='mb-3 text-xs font-bold uppercase text-[#526c19]'>Zhelf</p>
      <h1 className='text-3xl font-bold text-[#1d211e]'>Something went wrong.</h1>
      <p className='mt-3 text-[#5f6962]'>We couldn't load this page. Please try again.</p>
      <button type='button' onClick={reset} className='mt-6 min-h-11 rounded-md bg-[#c8ec55] px-5 text-sm font-bold text-[#1d211e] hover:bg-[#b7dc44]'>Try again</button>
    </main>
  );
}