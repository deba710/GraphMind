import type {
  IntervalInputState,
  IntervalValidationResult,
} from '../../types/workspace'
import { MathText } from '../common/MathText'

interface IntervalControlsProps {
  inputs: IntervalInputState
  validation: IntervalValidationResult
  heading?: string
  headingId?: string
  minLabel?: string
  maxLabel?: string
  minAriaLabel?: string
  maxAriaLabel?: string
  onChangeXMin: (value: string) => void
  onChangeXMax: (value: string) => void
}

export function IntervalControls({
  inputs,
  validation,
  heading = 'Graph interval',
  headingId = 'interval-heading',
  minLabel = 'x min',
  maxLabel = 'x max',
  minAriaLabel = 'x minimum',
  maxAriaLabel = 'x maximum',
  onChangeXMin,
  onChangeXMax,
}: IntervalControlsProps) {
  const intervalErrorMessage =
    validation.xMinError ?? validation.xMaxError ?? validation.rangeError

  const badgeTex =
    validation.isValid &&
    validation.xMin !== null &&
    validation.xMax !== null
      ? `[${validation.xMin},\\,${validation.xMax}]`
      : null

  return (
    <section className="control-section" aria-labelledby={headingId}>
      <div className="section-title-row">
        <h2 id={headingId}>{heading}</h2>
        {badgeTex ? (
          <span className="math-badge" aria-hidden="true">
            <MathText tex={badgeTex} />
          </span>
        ) : (
          <span className="math-badge math-badge--invalid">Invalid</span>
        )}
      </div>

      <div className="interval-grid">
        <label>
          <span>{minLabel}</span>
          <input
            type="text"
            inputMode="decimal"
            value={inputs.xMinInput}
            onChange={(event) => onChangeXMin(event.target.value)}
            aria-label={minAriaLabel}
            aria-invalid={Boolean(validation.xMinError || validation.rangeError)}
            spellCheck={false}
            autoComplete="off"
          />
        </label>
        <label>
          <span>{maxLabel}</span>
          <input
            type="text"
            inputMode="decimal"
            value={inputs.xMaxInput}
            onChange={(event) => onChangeXMax(event.target.value)}
            aria-label={maxAriaLabel}
            aria-invalid={Boolean(validation.xMaxError || validation.rangeError)}
            spellCheck={false}
            autoComplete="off"
          />
        </label>
      </div>

      {intervalErrorMessage && (
        <p className="field-error" role="alert">
          {intervalErrorMessage}
        </p>
      )}
    </section>
  )
}
