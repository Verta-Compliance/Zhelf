'use client';

import { useState } from 'react';

export default function ListingGallery({ images, title }: { images: string[]; title: string }) {
  const [selected, setSelected] = useState(0);

  if (!images.length) {
    return <div className='grid aspect-4/5 place-items-center rounded-md bg-[#e9ece6] text-sm text-[#5f6962]'>No photos available</div>;
  }

  return (
    <div className='grid gap-3'>
      <div className='aspect-4/5 overflow-hidden rounded-md bg-[#e9ece6]'>
        <img src={images[selected]} alt={`${title}, photo ${selected + 1}`} className='h-full w-full object-cover' />
      </div>
      {images.length > 1 ? (
        <div className='flex gap-2 overflow-x-auto pb-1' aria-label='Choose a listing photo'>
          {images.map((image, index) => (
            <button
              key={`${image}-${index}`}
              type='button'
              aria-label={`Show photo ${index + 1} of ${images.length}`}
              aria-pressed={selected === index}
              onClick={() => setSelected(index)}
              className={`size-16 shrink-0 overflow-hidden rounded-md border-2 ${selected === index ? 'border-[#526c19]' : 'border-transparent'}`}
            >
              <img src={image} alt='' className='h-full w-full object-cover' />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}