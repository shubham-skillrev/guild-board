import { cn } from '@/lib/utils/cn'

/**
 * Form field primitives.
 *
 * Inputs sit on a fill rather than a solid surface, so a form reads as recessed
 * into the card holding it instead of stacking another raised plane on top.
 */

const FIELD = [
  'w-full rounded-(--radius-control) bg-fill px-3 text-body text-label',
  // A border that clears 3:1 (WCAG 1.4.11) so an empty field is findable; the
  // placeholder colour comes from globals.css and clears 7:1 on this fill.
  // Focus is the global 2px outline, not a half-strength border.
  'border border-control-border',
  'aria-invalid:border-vermillion',
  'transition-colors',
].join(' ')

export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      // Sentence case at 13px, like the share form's labels. Small uppercase
      // labels read as a second heading style competing with the section titles.
      className={cn('block text-footnote text-ink-soft mb-1.5', className)}
      {...props}
    />
  )
}

/**
 * Pass `aria-invalid` and `aria-describedby` (pointing at a `FieldHint` or
 * `FieldError`) and the field announces its error and draws a red edge.
 */
export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(FIELD, 'h-(--control-h)', className)} {...props} />
}

export function Textarea({ className, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(FIELD, 'py-2.5 resize-y leading-relaxed', className)} {...props} />
}

/** Guidance under a field. Give it an id and point the field's
 *  `aria-describedby` at it, so it is read along with the label. */
export function FieldHint({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('mt-1 text-meta text-label-3', className)} {...props} />
}

/** An error under a field. Same wiring as FieldHint, plus `aria-invalid` on
 *  the field. Rendered as an alert so it is announced when it appears. */
export function FieldError({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p role="alert" className={cn('mt-1 text-meta text-danger-text', className)} {...props} />
}

/**
 * Character counter. Goes quiet until you are close to the cap, so it is not
 * nagging you through the whole of a short entry.
 */
export function CharCount({ value, max }: { value: string; max: number }) {
  const near = value.length > max * 0.8
  return (
    <p
      className={cn(
        'text-caption mt-1 text-right tabular transition-colors',
        near ? 'text-accent-text' : 'text-label-4',
      )}
    >
      {value.length}/{max}
    </p>
  )
}
