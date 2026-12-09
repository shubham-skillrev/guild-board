import { cn } from '@/lib/utils/cn'

/* A recessed fill with a control border that clears 3:1 (WCAG 1.4.11), so an
   empty field is still findable. Focus is the global 2px saffron outline from
   globals.css, not a tint of the border: a half-strength 1px line was 2:1. */
const FIELD =
  'w-full px-3 py-2 bg-sumi border border-control-border rounded-(--radius-control) text-footnote text-ink ' +
  'aria-invalid:border-vermillion transition-colors'

// Sentence case at 13px, the same as Field's Label and the share form.
const LABEL = 'block text-footnote text-ink-soft mb-1.5'

/** Field label matching the submit-modal treatment. */
export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn(LABEL, className)} {...props} />
}

/** Right-aligned character counter used under length-capped fields. */
export function CharCount({ value, max }: { value: string; max: number }) {
  return (
    <p className="text-meta text-cha mt-1 text-right tabular-nums">
      {value.length}/{max}
    </p>
  )
}

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(FIELD, className)} {...props} />
}

export function Textarea({ className, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(FIELD, 'font-mono resize-y', className)} {...props} />
}
