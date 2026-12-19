import { memo, useMemo } from 'react'
import { resolveTextLook, type StyleContext } from '../model/styles'
import type { Group, World } from '../model/types'
import { Glow } from './Glow'
import { TextOnPlacement } from './TextShape'

interface Props {
  group: Group
  members: World[]
  ctx: StyleContext
}

/** A group's halo (the soft union of its enlarged members) and its label. */
export const GroupShape = memo(function GroupShape({ group, members, ctx }: Props) {
  const look = useMemo(() => resolveTextLook(ctx, group.label.textStyleId), [ctx, group.label.textStyleId])
  const { halo } = group
  // the smallest member's enlarged disc: what the halo's falloff is fitted to, and how far its layers can shrink
  const smallest = halo && members.length > 0 ? Math.min(...members.map((m) => m.radius)) + halo.padding : 0
  return (
    <g data-id={group.id} className="el el-group">
      {halo && smallest > 0 && (
        <g className="halo">
          <Glow
            sigma={halo.blur}
            opacity={halo.opacity}
            thickness={2 * smallest}
            inner={smallest}
            draw={(spread) =>
              members.map((m) =>
                m.radius + halo.padding + spread > 0 ? (
                  <circle key={m.id} cx={m.center.x} cy={m.center.y} r={m.radius + halo.padding + spread} fill={halo.color} />
                ) : null,
              )
            }
          />
          {/* the glow takes no clicks: these do, so the group is grabbed by its halo */}
          {members.map((m) => (
            <circle key={m.id} className="hit" cx={m.center.x} cy={m.center.y} r={m.radius + halo.padding} fill="transparent" />
          ))}
        </g>
      )}
      {group.label.visible && group.name && <TextOnPlacement id={group.id} text={group.name} look={look} placement={group.label.placement} />}
    </g>
  )
})
