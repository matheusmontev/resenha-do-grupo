import type { AnchorHTMLAttributes, MouseEvent } from 'react';
import { isInternalClick, navigate } from './router.ts';

export interface LinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  /** Caminho interno, ex.: `/estudio`. */
  to: string;
}

/** Link interno: um `<a href>` de verdade (abre em nova aba, copia endereço) que navega sem recarregar. */
export function Link({ to, onClick, target, ...rest }: LinkProps) {
  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event);
    if (target && target !== '_self') return;
    if (!isInternalClick(event)) return;
    event.preventDefault();
    navigate(to);
  }
  return <a href={to} target={target} onClick={handleClick} {...rest} />;
}
