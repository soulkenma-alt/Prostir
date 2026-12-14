import { useEffect, useState } from 'react';
import { Image } from 'react-konva';
import type { Underlay } from '../model/types';

function useImage(src: string): HTMLImageElement | null {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    if (!src) {
      setImg(null);
      return;
    }
    const i = new window.Image();
    i.onload = () => setImg(i);
    i.src = src;
    return () => {
      i.onload = null;
    };
  }, [src]);
  return img;
}

export function UnderlayImage({ underlay }: { underlay: Underlay }) {
  const img = useImage(underlay.dataUrl);
  if (!img) return null;
  return (
    <Image
      image={img}
      x={underlay.x}
      y={underlay.y}
      width={underlay.widthPx * underlay.scale}
      height={underlay.heightPx * underlay.scale}
      opacity={underlay.opacity}
      listening={false}
    />
  );
}
