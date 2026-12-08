import React, { useEffect, useRef, useState } from 'react';
import mermaid from 'mermaid';
import { ArrowRight, GitBranch, Layers, Plus, Sparkles, X } from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { buildSafeFlowNodeSyntax, normalizeMermaidSource, quoteMermaidLabelText } from '../../lib/mermaidHelpers';
import { cleanupOrphanedMermaidErrors } from '../../lib/renderRichText';

interface MermaidDesignerModalProps {
  open: boolean;
  initialSource?: string;
  isEditingExisting?: boolean;
  onClose: () => void;
  onInsert: (mermaidSrc: string) => void;
}

type DiagramPresetType = 'flowchart' | 'mindmap' | 'sequence' | 'state' | 'class';
type NodeShape = 'rect' | 'round' | 'diamond' | 'stadium' | 'circle' | 'hexagon';
type ArrowStyle = '-->' | '-.->' | '==>';

interface VisualNode {
  id: string;
  label: string;
  shape: NodeShape;
}

const PRESET_TEMPLATES: Record<DiagramPresetType, { label: string; src: string }> = {
  flowchart: {
    label: 'Flowchart (TD)',
    src: `flowchart TD
  A["Trigger Event"] --> B{"Condition Met?"}
  B -->|Yes| C(["Apply Statutory Exception"])
  B -->|No| D["Standard Provision Applies"]`,
  },
  mindmap: {
    label: 'Mindmap',
    src: `mindmap
  root((Core Concept))
    Conditions
      Section Notice
      Time Limit
    Exceptions
      Force Majeure
      Written Waiver
    Exam Traps
      Strict Deadline`,
  },
  sequence: {
    label: 'Sequence',
    src: `sequenceDiagram
  participant S as Student / Party
  participant A as Authority
  S->>A: Submit Application within 30d
  A-->>S: Issue Notice & Hearing Date
  A->>S: Final Speaking Order`,
  },
  state: {
    label: 'State Machine',
    src: `stateDiagram-v2
  [*] --> Draft
  Draft --> Filed: Within Limitation
  Filed --> Hearing: Notice Served
  Hearing --> Adjudicated: Order Passed`,
  },
  class: {
    label: 'Hierarchy / Class',
    src: `classDiagram
  class CoreRule {
    +Condition
    +Threshold
    +compute()
  }
  class ExceptionA {
    +SafeHarbor
  }
  CoreRule <|-- ExceptionA`,
  },
};

export function MermaidDesignerModal({
  open,
  initialSource,
  isEditingExisting = false,
  onClose,
  onInsert,
}: MermaidDesignerModalProps) {
  const { preferences } = useStudy();
  const [preset, setPreset] = useState<DiagramPresetType>('flowchart');
  const [direction, setDirection] = useState<'TD' | 'LR'>('TD');
  const [source, setSource] = useState(initialSource || PRESET_TEMPLATES.flowchart.src);
  const [previewSvg, setPreviewSvg] = useState('');
  const [renderError, setRenderError] = useState('');

  const [nodes, setNodes] = useState<VisualNode[]>([
    { id: 'A', label: 'Trigger Event', shape: 'rect' },
    { id: 'B', label: 'Condition Met?', shape: 'diamond' },
    { id: 'C', label: 'Apply Exception', shape: 'stadium' },
    { id: 'D', label: 'Standard Rule', shape: 'rect' },
  ]);
  const [nodeId, setNodeId] = useState('E');
  const [nodeLabel, setNodeLabel] = useState('Final Compliance');
  const [nodeShape, setNodeShape] = useState<NodeShape>('round');

  const [fromId, setFromId] = useState('A');
  const [toId, setToId] = useState('E');
  const [arrowStyle, setArrowStyle] = useState<ArrowStyle>('-->');
  const [edgeLabel, setEdgeLabel] = useState('');

  const previewRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open && initialSource) {
      setSource(initialSource);
    } else if (open && !initialSource) {
      setSource(PRESET_TEMPLATES.flowchart.src);
    }
  }, [open, initialSource]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const renderDiagram = async () => {
      const normalized = normalizeMermaidSource(source);
      if (!normalized) {
        setPreviewSvg('');
        setRenderError('');
        return;
      }
      try {
        mermaid.initialize({
          startOnLoad: false,
          theme: preferences.darkMode ? 'dark' : 'default',
          securityLevel: 'strict',
          suppressErrorRendering: true,
        });
        await mermaid.parse(normalized);
        const id = `beliver-designer-${Date.now()}`;
        const { svg } = await mermaid.render(id, normalized);
        cleanupOrphanedMermaidErrors();
        if (!cancelled) {
          setPreviewSvg(svg);
          setRenderError('');
        }
      } catch (err) {
        cleanupOrphanedMermaidErrors();
        if (!cancelled) {
          setRenderError(err instanceof Error ? err.message : 'Check Mermaid syntax');
        }
      }
    };
    const t = window.setTimeout(() => {
      void renderDiagram();
    }, 140);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [open, source, preferences.darkMode]);

  if (!open) return null;

  const handleApplyTemplate = (kind: DiagramPresetType) => {
    setPreset(kind);
    let tpl = PRESET_TEMPLATES[kind].src;
    if (kind === 'flowchart') {
      tpl = tpl.replace(/^flowchart (TD|LR)/, `flowchart ${direction}`);
    }
    setSource(tpl);
  };

  const handleToggleDirection = () => {
    const nextDir = direction === 'TD' ? 'LR' : 'TD';
    setDirection(nextDir);
    if (/^(flowchart|graph)\s+(TD|TB|LR|RL)/m.test(source)) {
      setSource((prev) => prev.replace(/^(flowchart|graph)\s+(TD|TB|LR|RL)/m, `$1 ${nextDir}`));
    } else {
      setSource(`flowchart ${nextDir}\n${source}`);
    }
  };

  const handleAddNode = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = nodeId.replace(/[^a-zA-Z0-9_]/g, '').trim() || `N${nodes.length + 1}`;
    const safeLabel = nodeLabel.trim() || cleanId;
    const newNode: VisualNode = { id: cleanId, label: safeLabel, shape: nodeShape };
    setNodes((prev) => [...prev.filter((n) => n.id !== cleanId), newNode]);

    const syntax = buildSafeFlowNodeSyntax(cleanId, safeLabel, nodeShape);
    setSource((prev) => {
      const base = prev.trim() || `flowchart ${direction}`;
      return `${base}\n  ${syntax}`;
    });

    const code = cleanId.charCodeAt(0);
    if (cleanId.length === 1 && code >= 65 && code < 90) {
      setNodeId(String.fromCharCode(code + 1));
    } else {
      setNodeId(`N${nodes.length + 2}`);
    }
    setToId(cleanId);
    setNodeLabel('');
  };

  const handleConnectEdge = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fromId || !toId) return;
    const fromNode = nodes.find((n) => n.id === fromId);
    const toNode = nodes.find((n) => n.id === toId);
    const hasDef = (id: string) =>
      new RegExp(`\\b${id}\\s*(\\[|\\(|\\{)`).test(source);
    const left =
      fromNode && !hasDef(fromNode.id)
        ? buildSafeFlowNodeSyntax(fromNode.id, fromNode.label, fromNode.shape)
        : fromId;
    const right =
      toNode && !hasDef(toNode.id)
        ? buildSafeFlowNodeSyntax(toNode.id, toNode.label, toNode.shape)
        : toId;
    const rawEdge = edgeLabel.trim().replace(/\|/g, '');
    const labelPart = rawEdge
      ? `|${/[():,%&/]/.test(rawEdge) ? quoteMermaidLabelText(rawEdge) : rawEdge}|`
      : '';
    const edgeLine = `  ${left} ${arrowStyle}${labelPart} ${right}`;
    setSource((prev) => `${prev.trim() || `flowchart ${direction}`}\n${edgeLine}`);
    setEdgeLabel('');
  };

  const handleAutoFixSyntax = () => {
    setSource((prev) => normalizeMermaidSource(prev));
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-3 md:p-6">
      <div className="w-full max-w-5xl max-h-[92vh] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-gradient-to-r from-indigo-600/10 via-violet-500/10 to-sky-500/10 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-xs">
              <GitBranch className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display font-bold text-sm text-slate-900 dark:text-white">
                {isEditingExisting ? 'Edit Diagram in Note' : 'Visual Mermaid Diagram Studio'}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Build flowcharts, mindmaps &amp; sequences visually — punctuation like ( ), :, % is safely quoted
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleAutoFixSyntax}
              className="px-2.5 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-100/70 cursor-pointer whitespace-nowrap"
              title="Auto-quote punctuation in labels so Mermaid renders cleanly"
            >
              Auto-Quote Labels
            </button>
            <button
              type="button"
              onClick={handleToggleDirection}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              Flow: {direction === 'TD' ? 'Top → Down' : 'Left → Right'}
            </button>
            <button
              type="button"
              aria-label="Close Diagram Studio"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Template Selector Strip */}
        <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 flex flex-wrap items-center gap-1.5 shrink-0">
          <span className="text-[11px] font-semibold text-slate-500 mr-1 inline-flex items-center gap-1">
            <Layers className="w-3.5 h-3.5 text-indigo-500" /> Templates:
          </span>
          {(Object.keys(PRESET_TEMPLATES) as DiagramPresetType[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => handleApplyTemplate(key)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                preset === key
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
              }`}
            >
              {PRESET_TEMPLATES[key].label}
            </button>
          ))}
        </div>

        {/* Workspace Grid */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* Left Builder + Raw Code */}
          <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 p-3 space-y-3 overflow-y-auto">
            {/* Node Builder */}
            <form onSubmit={handleAddNode} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/30 space-y-2">
              <div className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5 text-indigo-600" /> Add / Update Flowchart Node
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <input
                  type="text"
                  value={nodeId}
                  onChange={(e) => setNodeId(e.target.value)}
                  placeholder="ID (e.g. E)"
                  className="px-2 py-1.5 rounded-lg border text-xs font-mono"
                />
                <select
                  aria-label="Node shape"
                  value={nodeShape}
                  onChange={(e) => setNodeShape(e.target.value as NodeShape)}
                  className="col-span-2 px-2 py-1.5 rounded-lg border text-xs"
                >
                  <option value="rect">Rectangle [Label]</option>
                  <option value="round">Rounded (Label)</option>
                  <option value="diamond">Decision &#123;Label&#125;</option>
                  <option value="stadium">Stadium ([Label])</option>
                  <option value="circle">Circle ((Label))</option>
                  <option value="hexagon">Hexagon &#123;&#123;Label&#125;&#125;</option>
                </select>
              </div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={nodeLabel}
                  onChange={(e) => setNodeLabel(e.target.value)}
                  placeholder="Node text label (any punctuation allowed)..."
                  className="flex-1 px-2.5 py-1.5 rounded-lg border text-xs"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 cursor-pointer whitespace-nowrap"
                >
                  + Node
                </button>
              </div>
            </form>

            {/* Edge Connector */}
            <form onSubmit={handleConnectEdge} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/30 space-y-2">
              <div className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                <ArrowRight className="w-3.5 h-3.5 text-emerald-600" /> Connect Nodes
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <select
                  aria-label="From node"
                  value={fromId}
                  onChange={(e) => setFromId(e.target.value)}
                  className="px-2 py-1.5 rounded-lg border text-xs font-mono"
                >
                  {nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.id} ({n.label.slice(0, 12)})
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Arrow style"
                  value={arrowStyle}
                  onChange={(e) => setArrowStyle(e.target.value as ArrowStyle)}
                  className="px-2 py-1.5 rounded-lg border text-xs font-mono"
                >
                  <option value="-->">--&gt; Solid</option>
                  <option value="-.->">-.&gt; Dotted</option>
                  <option value="==>">==&gt; Thick</option>
                </select>
                <select
                  aria-label="To node"
                  value={toId}
                  onChange={(e) => setToId(e.target.value)}
                  className="px-2 py-1.5 rounded-lg border text-xs font-mono"
                >
                  {nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.id} ({n.label.slice(0, 12)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={edgeLabel}
                  onChange={(e) => setEdgeLabel(e.target.value)}
                  placeholder="Optional edge condition (e.g. Yes, > 50%)..."
                  className="flex-1 px-2.5 py-1.5 rounded-lg border text-xs"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer whitespace-nowrap"
                >
                  Connect
                </button>
              </div>
            </form>

            {/* Raw Mermaid Source */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
                <span>Live Mermaid Code</span>
                <span className="font-mono">{source.split('\n').length} lines</span>
              </div>
              <textarea
                rows={8}
                value={source}
                onChange={(e) => setSource(e.target.value)}
                spellCheck={false}
                className="w-full rounded-xl border p-2.5 font-mono text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          {/* Right Live SVG Preview */}
          <div className="lg:col-span-7 p-4 flex flex-col min-h-[260px] overflow-hidden bg-slate-50 dark:bg-slate-950/40">
            <div className="flex items-center justify-between mb-2 shrink-0 gap-2">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-violet-500" /> Live Vector Preview
              </span>
              {renderError && (
                <span className="text-[11px] px-2 py-0.5 rounded bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 truncate max-w-xs">
                  {renderError}
                </span>
              )}
            </div>

            <div
              ref={previewRef}
              className="flex-1 min-h-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 overflow-auto flex items-center justify-center mermaid-wrap"
            >
              {renderError ? (
                <div className="text-center space-y-2 max-w-sm">
                  <div className="text-xs font-bold text-amber-700 dark:text-amber-300">
                    Syntax Needs a Quick Fix
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{renderError}</p>
                  <button
                    type="button"
                    onClick={handleAutoFixSyntax}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    Auto-Fix Label Quoting
                  </button>
                </div>
              ) : previewSvg ? (
                <div className="w-full flex justify-center" dangerouslySetInnerHTML={{ __html: previewSvg }} />
              ) : (
                <span className="text-xs text-slate-400">Rendering preview...</span>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2 bg-white dark:bg-slate-900 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={Boolean(renderError)}
            onClick={() => {
              onInsert(normalizeMermaidSource(source));
              onClose();
            }}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-xs font-bold shadow-sm hover:opacity-95 disabled:opacity-45 cursor-pointer"
          >
            {isEditingExisting ? 'Update Diagram in Note' : 'Insert Diagram into Note'}
          </button>
        </div>
      </div>
    </div>
  );
}
