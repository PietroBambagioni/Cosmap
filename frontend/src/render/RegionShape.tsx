import { memo, useMemo } from 'react'
import { sample, segments } from '../model/bezier'
import { pathData, pointsRect } from '../model/geometry'
import type { Region } from '../model/types'
import { FilledShape } from './FilledShape'
import { useDefId } from './ids'
import { PaintDef, paintRef } from './paint'

export const RegionShape = memo(function RegionShape({ region }: { region: Region }) {
  const defId = useDefId()
  const d = pathData(region.nodes, true)
  const area = pointsRect(region.nodes)!
  const outline = useMemo(() => sample(segments(region.nodes, true), 8).points, [region.nodes])
  const strokeId = defId(`region-stroke-${region.id}`)
  const { stroke } = region
  return (
    <g data-id={region.id} className="el el-region">
      <FilledShape id={defId(`region-${region.id}`)} fill={region.fill} area={area} outline={outline} shape={(paint, filter) => <path d={d} fill={paint} filter={filter} />} />
      {stroke && stroke.width > 0 && (
        <>
          <defs>
            <PaintDef id={strokeId} fill={stroke.paint} />
          </defs>
          <path
            d={d}
            fill="none"
            stroke={paintRef(strokeId, stroke.paint)}
            strokeWidth={stroke.width}
            strokeOpacity={stroke.opacity}
            strokeDasharray={stroke.dash?.join(' ')}
          />
        </>
      )}
    </g>
  )
})
