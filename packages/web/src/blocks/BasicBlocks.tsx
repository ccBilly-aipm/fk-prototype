import { AlertCircle, CheckCircle2, Inbox, Info, TriangleAlert } from 'lucide-react';
import { chartGeometry } from '../../../../skills/fk-prototype-html/scripts/lib/chart.mjs';
import { usePreviewButton } from '../preview/PreviewRuntime';
import type { BlockComponentProps } from './types';
import { ActionButton, TONE_TAG_CLASS } from './ui';

const NOTICE_ICONS = { info: Info, success: CheckCircle2, warning: TriangleAlert, danger: AlertCircle, empty: Inbox };

export function ChartBlock({ block }: BlockComponentProps<'Chart'>) {
  const { kind, title, unit } = block.props;
  const points = (block.props.points ?? []).filter((point) => point && Number.isFinite(point.value));
  const { width, height, zero, markers, bars } = chartGeometry(points);
  return (
    <figure className="min-w-0 rounded-md border border-line bg-white p-4">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-3 text-[14px] font-semibold text-ink">
        {title}{unit && <span className="text-xs font-normal text-ink-4">单位：{unit}</span>}
      </figcaption>
      {points.length === 0 ? <p className="py-8 text-center text-xs text-ink-4">暂无图表数据</p> : (
        <div className="mt-3 overflow-x-auto" style={{ scrollbarWidth: 'thin' }}>
          <div style={{ minWidth: points.length * 62 }}>
            <svg aria-hidden="true" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="block h-[152px] w-full">
              <line x1="0" x2={width} y1={zero} y2={zero} className="stroke-line-strong" vectorEffect="non-scaling-stroke" />
              {kind === 'bar' ? bars.map((bar, index) => <rect key={points[index].id} {...bar} rx="3" className="fill-brand" />) : (
                <>
                  <polyline points={markers.map(({ x, y }) => `${x},${y}`).join(' ')} fill="none" className="stroke-brand" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
                  {markers.map(({ x, y }, index) => (
                    <line key={points[index].id} x1={x} x2={x} y1={y - 0.1} y2={y + 0.1} strokeLinecap="round" className="stroke-brand" strokeWidth="6" vectorEffect="non-scaling-stroke" />
                  ))}
                </>
              )}
            </svg>
            <ul className="grid" style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}>
              {points.map(({ id, label, value }) => (
                <li key={id} className="px-1 pt-1.5 text-center text-[11px] leading-4 wrap-anywhere text-ink-4">
                  <span className="block font-medium tabular-nums text-ink-2">{value}</span>{label}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </figure>
  );
}

export function ActionBarBlock({ block, previewMode }: BlockComponentProps<'ActionBar'>) {
  const dispatch = usePreviewButton(previewMode, block.id);
  return (
    <div role="group" aria-label="操作按钮组" className="flex flex-wrap items-center gap-2 rounded-md border border-line bg-white px-4 py-3">
      {block.props.actions?.map((action) => (
        <ActionButton key={action.id} action={action} onClick={dispatch && (() => dispatch(action))} />
      ))}
    </div>
  );
}

export function NoticeBlock({ block }: BlockComponentProps<'Notice'>) {
  const { kind, title, description } = block.props;
  const Icon = NOTICE_ICONS[kind] ?? Info;
  return (
    <div className={kind === 'empty'
      ? 'flex flex-col items-center gap-2 rounded-md border border-dashed border-line bg-white px-4 py-7 text-center text-ink-4'
      : `flex items-start gap-2.5 rounded-md border px-4 py-3 ${TONE_TAG_CLASS[kind] ?? TONE_TAG_CLASS.info}`}>
      <Icon size={20} className="shrink-0" aria-hidden="true" />
      <div className="min-w-0 wrap-anywhere">
        <div className="text-[13px] font-semibold leading-5">{title}</div>
        {description && <p className="mt-0.5 whitespace-pre-wrap text-xs leading-5 text-ink-3">{description}</p>}
      </div>
    </div>
  );
}
