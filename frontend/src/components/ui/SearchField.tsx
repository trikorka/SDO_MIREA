import { useRef, type KeyboardEventHandler } from "react";
import { LoaderCircle, Search, X } from "lucide-react";

type Props = {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  controls?: string;
  busy?: boolean;
  onFocus?: () => void;
  onKeyDown?: KeyboardEventHandler<HTMLInputElement>;
};

export function SearchField({value,onChange,placeholder,controls,busy,onFocus,onKeyDown}: Props) {
  const input = useRef<HTMLInputElement>(null);
  return <div className="kit-search-field">
    <Search size={20} strokeWidth={1.5} aria-hidden="true"/>
    <input ref={input} type="search" value={value} onChange={e=>onChange(e.target.value)}
      aria-label={placeholder} placeholder={placeholder} maxLength={120} autoComplete="off"
      onFocus={onFocus} onKeyDown={onKeyDown} aria-controls={controls}/>
    {busy && <LoaderCircle className="kit-search-spinner" size={16} strokeWidth={1.5} aria-hidden="true"/>}
    {value && <button className="kit-search-clear" type="button" aria-label="Очистить поиск" onClick={()=>{onChange("");input.current?.focus();}}><X size={20} strokeWidth={1.5}/></button>}
  </div>;
}
