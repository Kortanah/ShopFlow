"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Background,
  BackgroundVariant,
  Connection,
  Controls,
  Edge,
  Handle,
  MarkerType,
  Node,
  NodeProps,
  Position,
  ReactFlow,
  ReactFlowProvider,
  addEdge,
  useEdgesState,
  useNodesState,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/client";
import { navigate } from "@/lib/router";
import { toast } from "sonner";
import {
  BookOpen,
  Bot,
  Info,
  MessageSquare,
  Plus,
  Save,
  Send,
  ShoppingCart,
  Table2,
  UserRound,
  Wrench,
  Zap,
  TableProperties,
  Trash2,
} from "lucide-react";

// ── Node catalog ────────────────────────────────────────────────────────────

type NodeKind = "trigger" | "agent" | "reply" | "knowledge" | "sheet_read" | "sheet_append" | "handoff" | "order";

const KIND_META: Record<NodeKind, { label: string; icon: typeof Bot; chip: string; desc: string; role: "source" | "brain" | "action" }> = {
  trigger: { label: "Trigger: WhatsApp message", icon: Zap, chip: "bg-marigold text-marigold-foreground", desc: "Starts the flow for every incoming customer message.", role: "source" },
  agent: { label: "AI Agent", icon: Bot, chip: "bg-canopy text-canopy-foreground", desc: "The brain. Reads connected knowledge, then answers or calls action tools.", role: "brain" },
  reply: { label: "Reply on WhatsApp", icon: Send, chip: "bg-canopy text-canopy-foreground", desc: "Sends the agent's answer back to the customer.", role: "action" },
  knowledge: { label: "Knowledge", icon: BookOpen, chip: "bg-secondary text-secondary-foreground", desc: "Feeds business info or catalog into the agent's context.", role: "source" },
  sheet_read: { label: "Google Sheet: read", icon: Table2, chip: "bg-secondary text-secondary-foreground", desc: "Feeds live rows (e.g. stock) into the agent's context.", role: "source" },
  sheet_append: { label: "Google Sheet: add row", icon: TableProperties, chip: "bg-canopy text-canopy-foreground", desc: "Tool: the agent may append a row (e.g. log an order).", role: "action" },
  handoff: { label: "Hand off to owner", icon: UserRound, chip: "bg-marigold text-marigold-foreground", desc: "Tool: flags the chat “Needs you” and the agent stays silent.", role: "action" },
  order: { label: "Create order", icon: ShoppingCart, chip: "bg-canopy text-canopy-foreground", desc: "Tool: the agent may capture an order into the board.", role: "action" },
};

function isNodeKind(v: string): v is NodeKind {
  return v in KIND_META;
}

// ── Custom node ─────────────────────────────────────────────────────────────

function FlowNodeCard({ data, selected }: NodeProps) {
  const kind = String((data as Record<string, unknown>).nodeKind ?? "knowledge");
  const meta = KIND_META[(isNodeKind(kind) ? kind : "knowledge") as NodeKind];
  const label = String((data as Record<string, unknown>).label ?? meta.label);
  const Icon = meta.icon;
  const noSource = kind === "reply";
  const noTarget = kind === "trigger";
  return (
    <div
      className={`w-52 rounded-2xl border-2 bg-card px-4 py-3 shadow-chunky transition-shadow ${selected ? "border-marigold shadow-lift" : ""}`}
    >
      {!noTarget && <Handle type="target" position={Position.Left} />}
      <div className="flex items-center gap-2.5">
        <span className={`grid size-8 shrink-0 place-items-center rounded-lg ${meta.chip}`}>
          <Icon className="size-4" />
        </span>
        <p className="text-[13px] font-bold leading-tight">{label}</p>
      </div>
      <p className="mt-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
        {meta.role === "brain" ? "brain" : meta.role === "source" ? "knowledge → context" : "action → tool"}
      </p>
      {!noSource && <Handle type="source" position={Position.Right} />}
    </div>
  );
}

const nodeTypes = { flow: FlowNodeCard };

function toFlowNode(n: { id: string; type: string; position: { x: number; y: number }; data: Record<string, unknown> }): Node {
  const kind = isNodeKind(n.type) ? n.type : "knowledge";
  return {
    id: n.id,
    type: "flow",
    position: n.position,
    data: { nodeKind: kind, label: String(n.data?.label ?? KIND_META[kind].label) },
  };
}

// ── Palette ─────────────────────────────────────────────────────────────────

const ADDABLE: NodeKind[] = ["knowledge", "sheet_read", "sheet_append", "order", "handoff", "reply"];

function FlowCanvasInner() {
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sheets, setSheets] = useState<{ id: string; name: string }[]>([]);
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await api.get<{ nodes: { id: string; type: string; position: { x: number; y: number }; data: Record<string, unknown> }[]; edges: Edge[] }>("/api/flow");
        setNodes(res.nodes.map(toFlowNode));
        setEdges(
          (res.edges ?? []).map((e) => ({
            ...e,
            animated: true,
            markerEnd: { type: MarkerType.ArrowClosed },
          }))
        );
        setLoaded(true);
      } catch {
        toast.error("Could not load your flow");
      }
      try {
        const s = await api.get<{ sheets: { id: string; name: string }[] }>("/api/sheets");
        setSheets(s.sheets);
      } catch {
        /* ignore */
      }
    })();
     
  }, []);

  const onConnect = useCallback((params: Connection) => {
    setEdges((eds) => addEdge({ ...params, animated: true, markerEnd: { type: MarkerType.ArrowClosed } }, eds));
  }, [setEdges]);

  const selected = useMemo(() => nodes.find((n) => n.id === selectedId) ?? null, [nodes, selectedId]);

  function addNode(kind: NodeKind) {
    const id = `${kind}-${Date.now().toString(36)}`;
    const maxX = nodes.reduce((m, n) => Math.max(m, n.position.x), 0);
    const newNode: Node = {
      id,
      type: "flow",
      position: { x: maxX + 80, y: 160 + (nodes.length % 4) * 30 },
      data: { nodeKind: kind, label: KIND_META[kind].label },
    };
    setNodes((ns) => [...ns, newNode]);
    setSelectedId(id);
  }

  function updateSelected(patch: Record<string, unknown>) {
    if (!selectedId) return;
    setNodes((ns) => ns.map((n) => (n.id === selectedId ? { ...n, data: { ...n.data, ...patch } } : n)));
  }

  function deleteSelected() {
    if (!selectedId) return;
    setNodes((ns) => ns.filter((n) => n.id !== selectedId));
    setEdges((es) => es.filter((e) => e.source !== selectedId && e.target !== selectedId));
    setSelectedId(null);
  }

  async function save() {
    setSaving(true);
    try {
      const outNodes = nodes.map((n) => ({
        id: n.id,
        type: String((n.data as Record<string, unknown>).nodeKind ?? "knowledge"),
        position: n.position,
        data: { label: String((n.data as Record<string, unknown>).label ?? "") },
      }));
      const outEdges = edges.map((e) => ({ id: e.id, source: e.source, target: e.target, label: e.label }));
      await api.put("/api/flow", { nodes: outNodes, edges: outEdges });
      toast.success("Flow saved — the agent uses it on the next message 🕸️");
    } catch {
      toast.error("Could not save the flow");
    } finally {
      setSaving(false);
    }
  }

  const counts = useMemo(() => {
    const kinds = nodes.map((n) => String((n.data as Record<string, unknown>).nodeKind));
    return {
      knowledge: kinds.filter((k) => ["knowledge", "sheet_read"].includes(k)).length,
      actions: kinds.filter((k) => ["order", "sheet_append", "handoff", "reply"].includes(k)).length,
      hasAgent: kinds.includes("agent"),
    };
  }, [nodes]);

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-2xl font-bold">Flow canvas</h2>
          <p className="text-sm text-muted-foreground">
            Knowledge nodes feed the agent's context · action nodes become tools it may use. Draw it your way.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="gap-1.5 rounded-full bg-card px-3 py-1.5 shadow-chunky">
            <Info className="size-3.5 text-canopy" /> {counts.knowledge} sources · {counts.actions} tools {counts.hasAgent ? "" : "· add an AI Agent node"}
          </Badge>
          <Button variant="outline" className="gap-2 bg-card" onClick={() => navigate("/app/agent")}>
            <MessageSquare className="size-4" /> Test chat
          </Button>
          <Button className="gap-2 bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={save} disabled={saving || !loaded}>
            <Save className="size-4" /> {saving ? "Saving…" : "Save flow"}
          </Button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <div className="h-[62vh] min-h-[480px] overflow-hidden rounded-3xl border-2 bg-card shadow-lift">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            nodeTypes={nodeTypes}
            onNodeClick={(_, n) => setSelectedId(n.id)}
            onPaneClick={() => setSelectedId(null)}
            fitView
            proOptions={{ hideAttribution: true }}
            deleteKeyCode={["Backspace", "Delete"]}
          >
            <Background variant={BackgroundVariant.Dots} gap={22} size={1.6} color="var(--canvas-dot)" />
            <Controls showInteractive={false} />
          </ReactFlow>
        </div>

        {/* Side panel */}
        <div className="space-y-4">
          {selected ? (
            <div className="rounded-2xl border-2 bg-card p-4 shadow-chunky">
              <div className="mb-3 flex items-center justify-between">
                <p className="font-heading text-sm font-bold">Configure node</p>
                <Button variant="ghost" size="icon" className="size-7" onClick={deleteSelected} aria-label="Delete node">
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Label</Label>
                  <Input
                    value={String((selected.data as Record<string, unknown>).label ?? "")}
                    onChange={(e) => updateSelected({ label: e.target.value })}
                  />
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {KIND_META[(isNodeKind(String((selected.data as Record<string, unknown>).nodeKind)) ? (String((selected.data as Record<string, unknown>).nodeKind) as NodeKind) : "knowledge")].desc}
                </p>
                {String((selected.data as Record<string, unknown>).nodeKind) === "sheet_read" && (
                  <div className="space-y-1.5">
                    <Label className="text-xs">Sheet to read</Label>
                    <select
                      className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                      value={String((selected.data as Record<string, unknown>).sheetName ?? sheets[0]?.name ?? "")}
                      onChange={(e) => updateSelected({ sheetName: e.target.value })}
                    >
                      {sheets.map((s) => (
                        <option key={s.id} value={s.name}>{s.name}</option>
                      ))}
                    </select>
                  </div>
                )}
                {String((selected.data as Record<string, unknown>).nodeKind) === "sheet_append" && (
                  <div className="space-y-1.5">
                    <Label className="text-xs">Sheet to append</Label>
                    <select
                      className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                      value={String((selected.data as Record<string, unknown>).sheetName ?? sheets[0]?.name ?? "")}
                      onChange={(e) => updateSelected({ sheetName: e.target.value })}
                    >
                      {sheets.map((s) => (
                        <option key={s.id} value={s.name}>{s.name}</option>
                      ))}
                    </select>
                  </div>
                )}
                {String((selected.data as Record<string, unknown>).nodeKind) === "agent" && (
                  <p className="rounded-xl bg-secondary px-3 py-2 text-xs text-secondary-foreground">
                    The agent reads every node connected to it — knowledge becomes context, actions become tools.
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border-2 border-dashed p-4 text-center text-xs text-muted-foreground">
              Click a node to configure it. Drag from a dot to connect. Backspace removes the selection.
            </div>
          )}

          <div className="rounded-2xl border-2 bg-card p-4 shadow-chunky">
            <p className="mb-2.5 font-heading text-sm font-bold">Add a node</p>
            <div className="space-y-1.5">
              {ADDABLE.map((k) => {
                const meta = KIND_META[k];
                return (
                  <button
                    key={k}
                    onClick={() => addNode(k)}
                    className="flex w-full items-center gap-2.5 rounded-xl border bg-background px-3 py-2 text-left text-xs font-semibold transition-colors hover:bg-muted"
                  >
                    <span className={`grid size-6 place-items-center rounded-md ${meta.chip}`}>
                      <meta.icon className="size-3" />
                    </span>
                    {meta.label}
                    <Plus className="ml-auto size-3.5 text-muted-foreground" />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border-2 bg-marigold/15 p-4 text-xs leading-relaxed text-marigold-foreground shadow-chunky">
            <p className="flex items-center gap-1.5 font-bold"><Wrench className="size-3.5" /> How wiring affects the agent</p>
            <p className="mt-1.5">
              Connect <strong>Business Info / Catalog / Sheet read</strong> to the agent to feed its brain. Connect{" "}
              <strong>Order / Sheet add / Hand-off</strong> to give it tools. Nothing connected = no tool, no guessing.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function FlowCanvasView() {
  return (
    <ReactFlowProvider>
      <FlowCanvasInner />
    </ReactFlowProvider>
  );
}
