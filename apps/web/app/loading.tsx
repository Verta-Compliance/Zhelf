export default function Loading() {
  return (
    <main className='mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8' aria-busy='true' aria-label='Loading marketplace'>
      <div className='h-7 w-48 animate-pulse rounded bg-[#e5e9e1] motion-reduce:animate-none' />
      <div className='mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4' aria-hidden='true'>
        {[1, 2, 3, 4].map((item) => (
          <div key={item} className='space-y-3'>
            <div className='aspect-4/5 animate-pulse rounded-md bg-[#e5e9e1] motion-reduce:animate-none' />
            <div className='h-4 w-3/4 animate-pulse rounded bg-[#e5e9e1] motion-reduce:animate-none' />
            <div className='h-3 w-1/2 animate-pulse rounded bg-[#e5e9e1] motion-reduce:animate-none' />
          </div>
        ))}
      </div>
    </main>
  );
}