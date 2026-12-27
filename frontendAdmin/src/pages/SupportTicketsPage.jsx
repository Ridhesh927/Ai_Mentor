import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Ticket,
  User,
  Clock,
  MessageSquare,
  Send,
  RefreshCw,
  Search,
  AlertCircle,
  CheckCircle2,
  XCircle,
  CircleDot,
} from "lucide-react";
import { callApi } from "../utils/api";
import { useToast } from "../context/ToastContext";

const STATUS_OPTIONS = {
  open: ["in_progress", "resolved", "closed"],
  in_progress: ["waiting_for_learner", "resolved", "closed"],
  waiting_for_learner: ["in_progress", "resolved", "closed"],
  resolved: ["open", "closed"],
  closed: [],
};

const STATUS_STYLES = {
  open: "bg-blue-500/10 text-blue-400 border-blue-500/20",
  in_progress: "bg-orange-500/10 text-orange-400 border-orange-500/20",
  waiting_for_learner: "bg-purple-500/10 text-purple-400 border-purple-500/20",
  resolved: "bg-green-500/10 text-green-400 border-green-500/20",
  closed: "bg-red-500/10 text-red-400 border-red-500/20",
};

const PRIORITY_STYLES = {
  low: "text-slate-400",
  normal: "text-blue-400",
  high: "text-orange-400",
  urgent: "text-red-400",
};

const formatLabel = (value = "") =>
  value.replaceAll("_", " ").replace(/\b\w/g, (char) => char.toUpperCase());

const formatDate = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
};

function StatusBadge({ status }) {
  return (
    <span
      className={`inline-flex items-center px-3 py-1 rounded-full text-[10px] font-bold uppercase border ${
        STATUS_STYLES[status] || "bg-canvas-alt text-muted border-border"
      }`}
    >
      {formatLabel(status)}
    </span>
  );
}

function SupportTicketsPage() {
  const { showToast } = useToast();

  const [tickets, setTickets] = useState([]);
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [reply, setReply] = useState("");
  const [replying, setReplying] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [error, setError] = useState("");

  const fetchTickets = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const response = await callApi("/admin/support-tickets");
      const list = Array.isArray(response?.tickets) ? response.tickets : [];

      setTickets(list);
      return list;
    } catch (err) {
      setError(err.message || "Failed to load support tickets");
      showToast(err.message || "Failed to load support tickets", "error");
      return [];
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  const fetchTicketDetail = useCallback(async (id) => {
    if (!id) return;

    try {
      setDetailLoading(true);
      const response = await callApi(`/admin/support-tickets/${id}`);
      setSelectedTicket(response?.ticket || null);
    } catch (err) {
      showToast(err.message || "Failed to load ticket details", "error");
    } finally {
      setDetailLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchTickets();
  }, [fetchTickets]);

  useEffect(() => {
    if (!tickets.length) {
      setSelectedId(null);
      setSelectedTicket(null);
      return;
    }

    if (!selectedId || !tickets.some((ticket) => ticket.id === selectedId)) {
      setSelectedId(tickets[0].id);
    }
  }, [tickets, selectedId]);

  useEffect(() => {
    if (selectedId) {
      fetchTicketDetail(selectedId);
    }
  }, [selectedId, fetchTicketDetail]);

  const filteredTickets = useMemo(() => {
    const term = search.trim().toLowerCase();

    return tickets.filter((ticket) => {
      const matchesStatus =
        statusFilter === "all" || ticket.status === statusFilter;

      const matchesSearch =
        !term ||
        ticket.subject?.toLowerCase().includes(term) ||
        ticket.requester?.name?.toLowerCase().includes(term) ||
        ticket.requester?.email?.toLowerCase().includes(term);

      return matchesStatus && matchesSearch;
    });
  }, [tickets, search, statusFilter]);

  const counts = useMemo(() => ({
    all: tickets.length,
    open: tickets.filter((ticket) => ticket.status === "open").length,
    in_progress: tickets.filter((ticket) => ticket.status === "in_progress").length,
    resolved: tickets.filter((ticket) => ticket.status === "resolved").length,
    closed: tickets.filter((ticket) => ticket.status === "closed").length,
  }), [tickets]);

  const handleReply = async (event) => {
    event.preventDefault();

    const message = reply.trim();
    if (!message || !selectedTicket || replying) return;

    try {
      setReplying(true);

      await callApi(
        `/admin/support-tickets/${selectedTicket.id}/messages`,
        {
          method: "POST",
          body: JSON.stringify({ message }),
        },
      );

      setReply("");
      await fetchTicketDetail(selectedTicket.id);
      await fetchTickets();
      showToast("Reply sent successfully", "success");
    } catch (err) {
      showToast(err.message || "Failed to send reply", "error");
    } finally {
      setReplying(false);
    }
  };

  const handleStatusChange = async (status) => {
    if (!selectedTicket || !status || updatingStatus) return;

    try {
      setUpdatingStatus(true);

      await callApi(
        `/admin/support-tickets/${selectedTicket.id}/status`,
        {
          method: "PATCH",
          body: JSON.stringify({ status }),
        },
      );

      await fetchTicketDetail(selectedTicket.id);
      await fetchTickets();
      showToast("Ticket status updated successfully", "success");
    } catch (err) {
      showToast(err.message || "Failed to update ticket status", "error");
    } finally {
      setUpdatingStatus(false);
    }
  };

  const messages = useMemo(() => {
    return [...(selectedTicket?.messages || [])].sort(
      (a, b) => new Date(a.createdAt) - new Date(b.createdAt),
    );
  }, [selectedTicket]);

  const availableStatuses = selectedTicket
    ? STATUS_OPTIONS[selectedTicket.status] || []
    : [];

  return (
    <div className="p-4 md:p-7 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl md:text-3xl font-bold tracking-tight">
            Support Tickets
          </h2>
          <p className="text-muted text-sm mt-1">
            Review learner requests, respond to messages, and manage ticket status.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchTickets}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-border bg-canvas-alt text-sm font-bold text-main hover:border-blue-500/40 transition disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: "Total Tickets", value: counts.all, icon: Ticket, color: "text-blue-400" },
          { label: "Open", value: counts.open, icon: AlertCircle, color: "text-orange-400" },
          { label: "In Progress", value: counts.in_progress, icon: CircleDot, color: "text-purple-400" },
          { label: "Resolved", value: counts.resolved, icon: CheckCircle2, color: "text-green-400" },
        ].map((item) => (
          <div
            key={item.label}
            className="p-4 rounded-2xl border border-border bg-canvas-alt/50"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-muted font-medium">{item.label}</p>
              <item.icon className={`w-4 h-4 ${item.color}`} />
            </div>
            <p className="text-2xl font-black text-main mt-2 tabular-nums">
              {item.value}
            </p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(280px,0.85fr)_minmax(0,1.6fr)] gap-5 min-h-[600px]">
        <section className="rounded-2xl border border-border bg-canvas-alt/30 overflow-hidden flex flex-col min-h-[400px]">
          <div className="p-4 border-b border-border space-y-3">
            <h3 className="font-bold text-main">All Tickets</h3>

            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search subject or learner..."
                className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-canvas-alt border border-border text-sm text-main placeholder:text-muted focus:outline-none focus:border-blue-500/50"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-canvas-alt border border-border text-sm text-main focus:outline-none focus:border-blue-500/50"
            >
              <option value="all">All statuses ({counts.all})</option>
              <option value="open">Open ({counts.open})</option>
              <option value="in_progress">In Progress ({counts.in_progress})</option>
              <option value="waiting_for_learner">Waiting for Learner</option>
              <option value="resolved">Resolved ({counts.resolved})</option>
              <option value="closed">Closed ({counts.closed})</option>
            </select>
          </div>

          <div className="flex-1 overflow-y-auto">
            {loading ? (
              <p className="p-8 text-center text-sm text-muted">Loading tickets...</p>
            ) : error ? (
              <div className="p-6 text-center space-y-3">
                <AlertCircle className="w-8 h-8 text-red-400 mx-auto" />
                <p className="text-sm text-red-400">{error}</p>
                <button
                  type="button"
                  onClick={fetchTickets}
                  className="text-xs font-bold text-blue-400 hover:underline"
                >
                  Try again
                </button>
              </div>
            ) : filteredTickets.length === 0 ? (
              <div className="p-10 text-center text-muted">
                <Ticket className="w-9 h-9 mx-auto mb-3 opacity-40" />
                <p className="text-sm">No support tickets found.</p>
              </div>
            ) : (
              filteredTickets.map((ticket) => (
                <button
                  type="button"
                  key={ticket.id}
                  onClick={() => setSelectedId(ticket.id)}
                  className={`w-full text-left p-4 border-b border-border transition ${
                    selectedId === ticket.id
                      ? "bg-blue-500/10 border-l-2 border-l-blue-500"
                      : "hover:bg-white/5"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-bold text-sm text-main line-clamp-2">
                      {ticket.subject}
                    </p>
                    <StatusBadge status={ticket.status} />
                  </div>

                  <div className="flex items-center gap-2 mt-2 text-xs text-muted">
                    <User className="w-3 h-3" />
                    <span className="truncate">
                      {ticket.requester?.name || "Unknown learner"}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 mt-3 text-[10px] uppercase tracking-wide">
                    <span className="text-muted">{formatLabel(ticket.category)}</span>
                    <span className={`font-bold ${PRIORITY_STYLES[ticket.priority] || "text-muted"}`}>
                      {formatLabel(ticket.priority || "normal")} priority
                    </span>
                    <span className="text-muted ml-auto">
                      {formatDate(ticket.createdAt)}
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-border bg-canvas-alt/30 overflow-hidden flex flex-col min-h-[600px]">
          {!selectedId ? (
            <div className="flex-1 flex flex-col items-center justify-center text-muted p-8">
              <MessageSquare className="w-12 h-12 mb-3 opacity-40" />
              <p className="font-semibold">Select a ticket</p>
              <p className="text-xs mt-1">Choose a ticket to view its conversation.</p>
            </div>
          ) : detailLoading && !selectedTicket ? (
            <div className="flex-1 flex items-center justify-center text-muted text-sm">
              Loading ticket details...
            </div>
          ) : selectedTicket ? (
            <>
              <div className="p-5 border-b border-border space-y-4">
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[10px] uppercase tracking-widest text-muted font-bold mb-1">
                      Ticket Details
                    </p>
                    <h3 className="text-lg font-bold text-main break-words">
                      {selectedTicket.subject}
                    </h3>
                  </div>
                  <StatusBadge status={selectedTicket.status} />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl bg-canvas-alt border border-border p-3">
                    <p className="text-muted uppercase tracking-wide text-[10px] mb-1">
                      Learner
                    </p>
                    <p className="font-bold text-main">
                      {selectedTicket.requester?.name || "Unknown learner"}
                    </p>
                    <p className="text-muted break-all">
                      {selectedTicket.requester?.email || ""}
                    </p>
                  </div>

                  <div className="rounded-xl bg-canvas-alt border border-border p-3">
                    <p className="text-muted uppercase tracking-wide text-[10px] mb-1">
                      Category / Priority
                    </p>
                    <p className="font-bold text-main">
                      {formatLabel(selectedTicket.category)} /{" "}
                      <span className={PRIORITY_STYLES[selectedTicket.priority] || ""}>
                        {formatLabel(selectedTicket.priority)}
                      </span>
                    </p>
                    <p className="text-muted mt-1">
                      Assigned: {selectedTicket.assignedAdmin?.name || "Unassigned"}
                    </p>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <label
                    htmlFor="ticket-status"
                    className="text-xs text-muted font-bold"
                  >
                    Update status:
                  </label>
                  <select
                    id="ticket-status"
                    value=""
                    disabled={updatingStatus || availableStatuses.length === 0}
                    onChange={(event) => handleStatusChange(event.target.value)}
                    className="sm:max-w-xs px-3 py-2 rounded-xl bg-canvas-alt border border-border text-sm text-main focus:outline-none focus:border-blue-500/50 disabled:opacity-50"
                  >
                    <option value="">
                      {updatingStatus ? "Updating..." : "Choose next status"}
                    </option>
                    {availableStatuses.map((status) => (
                      <option key={status} value={status}>
                        {formatLabel(status)}
                      </option>
                    ))}
                  </select>
                  {selectedTicket.status === "closed" && (
                    <span className="text-xs text-red-400">This ticket is closed.</span>
                  )}
                </div>
              </div>

              <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[520px]">
                <div className="text-[10px] uppercase tracking-widest text-muted font-bold">
                  Conversation ({messages.length} messages)
                </div>

                {messages.length === 0 ? (
                  <p className="text-sm text-muted text-center py-10">
                    No messages in this ticket yet.
                  </p>
                ) : (
                  messages.map((message) => {
                    const isAdmin = message.senderType === "admin";
                    const senderName = isAdmin
                      ? message.adminSender?.name || "Admin"
                      : message.sender?.name || "Learner";

                    return (
                      <div
                        key={message.id}
                        className={`flex ${isAdmin ? "justify-end" : "justify-start"}`}
                      >
                        <div
                          className={`max-w-[90%] sm:max-w-[80%] rounded-2xl p-4 border ${
                            isAdmin
                              ? "bg-blue-500/10 border-blue-500/20"
                              : "bg-canvas-alt border-border"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-4 mb-2">
                            <span className={`text-xs font-bold ${isAdmin ? "text-blue-400" : "text-main"}`}>
                              {senderName} {isAdmin ? "(Staff)" : "(Learner)"}
                            </span>
                            <span className="text-[10px] text-muted whitespace-nowrap">
                              {formatDate(message.createdAt)}
                            </span>
                          </div>
                          <p className="text-sm text-main whitespace-pre-wrap break-words leading-relaxed">
                            {message.message}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <form
                onSubmit={handleReply}
                className="p-4 border-t border-border bg-canvas-alt/50 space-y-3"
              >
                <label
                  htmlFor="admin-ticket-reply"
                  className="text-xs font-bold text-muted uppercase tracking-wide"
                >
                  Your reply
                </label>
                <textarea
                  id="admin-ticket-reply"
                  value={reply}
                  onChange={(event) => setReply(event.target.value)}
                  rows={3}
                  maxLength={5000}
                  disabled={selectedTicket.status === "closed" || replying}
                  placeholder={
                    selectedTicket.status === "closed"
                      ? "This ticket is closed."
                      : "Write a response to the learner..."
                  }
                  className="w-full px-4 py-3 rounded-xl bg-canvas-alt border border-border text-sm text-main placeholder:text-muted resize-y focus:outline-none focus:border-blue-500/50 disabled:opacity-50"
                />
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[10px] text-muted">
                    {reply.length}/5000 characters
                  </span>
                  <button
                    type="submit"
                    disabled={
                      !reply.trim() ||
                      replying ||
                      selectedTicket.status === "closed"
                    }
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-bold hover:bg-blue-700 transition disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Send className="w-4 h-4" />
                    {replying ? "Sending..." : "Send Reply"}
                  </button>
                </div>
              </form>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-muted text-sm">
              Could not load ticket details. Select the ticket again.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default SupportTicketsPage;
