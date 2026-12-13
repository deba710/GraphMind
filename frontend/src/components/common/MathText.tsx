import katex from 'katex'
import { useMemo } from 'react'

interface MathTextProps {
  tex: string
  className?: string
  displayMode?: boolean
}

export function MathText({
  tex,
  className,
  displayMode = false,
}: MathTextProps) {
  const html = useMemo(
    () =>
      katex.renderToString(tex, {
        displayMode,
        throwOnError: false,
        strict: false,
      }),
    [tex, displayMode],
  )

  return (
    <span
      className={className}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}
