// Shows the kn5 node tree (the parts the car is made of) as an expandable list.
// Children are only rendered when you open a node, so huge trees stay fast.

import { useState } from 'react'
import { isHiddenByDefault } from '../three/buildCarObject.js'

const TYPE_ICON = { base: '▣', mesh: '◆', skinnedMesh: '◇' }

function TreeNode({ node, depth }) {
  const [open, setOpen] = useState(depth < 1)
  const hasChildren = node.children.length > 0
  const hidden = !node.active || isHiddenByDefault(node.name) || (node.mesh && !node.mesh.visible)

  return (
    <li>
      <button
        onClick={() => hasChildren && setOpen(!open)}
        className={`flex w-full items-center gap-1 rounded px-1 text-left hover:bg-zinc-800 ${
          hidden ? 'text-zinc-600' : 'text-zinc-300'
        }`}
        title={hidden ? 'Hidden in the normal outside view' : node.type}
      >
        <span className="w-3 shrink-0 text-zinc-500">{hasChildren ? (open ? '▾' : '▸') : ''}</span>
        <span className="shrink-0 text-zinc-500">{TYPE_ICON[node.type]}</span>
        <span className="truncate">{node.name || '(unnamed)'}</span>
        {hasChildren && <span className="ml-auto shrink-0 text-zinc-600">{node.children.length}</span>}
      </button>
      {open && hasChildren && (
        <ul className="ml-3 border-l border-zinc-800 pl-1">
          {node.children.map((child, i) => (
            <TreeNode key={i} node={child} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  )
}

export default function NodeTree({ root }) {
  return (
    <ul className="text-xs" data-testid="node-tree">
      <TreeNode node={root} depth={0} />
    </ul>
  )
}
