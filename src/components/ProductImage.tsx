import { Coffee, Croissant, Utensils } from 'lucide-react';
import { useState } from 'react';

interface ProductImageProps {
  imageUrl?: string;
  name: string;
  category: 'bakery' | 'roastery' | 'catering' | 'experience';
  className?: string;
}

export function ProductImage({ imageUrl, name, category, className = '' }: ProductImageProps) {
  const [failed, setFailed] = useState(false);

  if (imageUrl && !failed) {
    return (
      <img
        src={imageUrl}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`object-cover ${className}`}
      />
    );
  }

  const Icon =
    category === 'roastery' ? Coffee : category === 'experience' ? Utensils : Croissant;

  return (
    <div
      className={`flex flex-col items-center justify-center bg-gradient-to-br from-stone-100 to-emerald-50/70 text-slate-700 p-4 text-center ${className}`}
      role="img"
      aria-label={name}
    >
      <div className="w-10 h-10 rounded-full bg-white border border-slate-200 flex items-center justify-center mb-2 text-emerald-800">
        <Icon className="w-5 h-5" />
      </div>
      <span className="text-xs font-medium text-slate-700 line-clamp-2 max-w-[180px]">{name}</span>
    </div>
  );
}
