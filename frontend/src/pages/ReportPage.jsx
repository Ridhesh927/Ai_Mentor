
import { apiFetch as fetch } from "../lib/api";
import React, { useCallback, useEffect, useState } from "react";
import {
  Flag,
  Mail,
  Phone,
  FileText,
  Award,
  CheckCircle2,
  AlertCircle,
  MessageSquare,
  Plus,
  ArrowLeft,
  Send,
  Clock,
} from "lucide-react";
import API_BASE_URL from "../lib/api";
import FloatingAssistant from "../components/common/FloatingAssistant";
import LoadingSpinner from "../components/common/LoadingSpinner";
import { getErrorMessage } from "../lib/errorHandling.js";

const statusStyles = {
  open: "bg-blue-500/10 text-blue-500",
  in_progress: "bg-amber-500/10 text-amber-500",
  waiting_for_learner: "bg-purple-500/10 text-purple-500",
  resolved: "bg-green-500/10 text-green-500",
  closed: "bg-gray-500/10 text-gray-500",
};

const formatStatus = (status = "open") =>
  status.replaceAll("_", " ");

const formatDate = (date) => {
  if (!date) return "";
  const parsedDate = new Date(date);
  return Number.isNaN(parsedDate.getTime())
    ? ""
    : parsedDate.toLocaleString();
};

const ReportPage = () => {
  // Certificate report state
  const [form, setForm] = useState({
    email: "",
    phone: "",
    description: "",
  });

  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});

  // Support ticket state
  const [activeTab, setActiveTab] = useState("report");
  const [tickets, setTickets] = useState([]);
  const [ticketsLoading, setTicketsLoading] = useState(false);
  const [ticketError, setTicketError] = useState("");
  const [ticketSuccess, setTicketSuccess] = useState("");
  const [selectedTicket, setSelectedTicket] = useState(null);

  const [ticketForm, setTicketForm] = useState({
    subject: "",
    category: "technical",
    priority: "normal",
    message: "",
  });

  const [ticketSubmitting, setTicketSubmitting] = useState(false);
  const [replyMessage, setReplyMessage] = useState("");
  const [replySubmitting, setReplySubmitting] = useState(false);

  // Load support ticket history
  const loadTickets = useCallback(async () => {
    setTicketsLoading(true);
    setTicketError("");

    try {
      const response = await fetch(
        `${API_BASE_URL}/api/course-reports/tickets`
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message || "Failed to load support tickets."
        );
      }

      setTickets(data.tickets || []);
    } catch (err) {
      setTicketError(
        err.message || "Failed to load support tickets."
      );
    } finally {
      setTicketsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === "tickets") {
      loadTickets();
    }
  }, [activeTab, loadTickets]);

  // Certificate report form handling
  const handleChange = (e) => {
    const { name, value } = e.target;

    setForm((prev) => ({
      ...prev,
      [name]: value,
    }));

    setFieldErrors((prev) => ({
      ...prev,
      [name]: undefined,
    }));

    setError("");
  };

  // Create a new support ticket
  const handleTicketSubmit = async (e) => {
    e.preventDefault();

    setTicketError("");
    setTicketSuccess("");

    if (ticketForm.subject.trim().length < 3) {
      setTicketError(
        "Subject must contain at least 3 characters."
      );
      return;
    }

    if (!ticketForm.message.trim()) {
      setTicketError("Please describe your issue.");
      return;
    }

    setTicketSubmitting(true);

    try {
      const response = await fetch(
        `${API_BASE_URL}/api/course-reports/tickets`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            ...ticketForm,
            subject: ticketForm.subject.trim(),
            message: ticketForm.message.trim(),
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message || "Failed to create support ticket."
        );
      }

      setTicketForm({
        subject: "",
        category: "technical",
        priority: "normal",
        message: "",
      });

      setSelectedTicket(null);
      setTicketSuccess(
        "Your support ticket has been submitted successfully."
      );

      await loadTickets();
    } catch (err) {
      setTicketError(
        err.message || "Failed to create support ticket."
      );
    } finally {
      setTicketSubmitting(false);
    }
  };

  // Open a ticket and load its conversation
  const openTicket = async (ticketId) => {
    setTicketError("");
    setTicketSuccess("");

    try {
      const response = await fetch(
        `${API_BASE_URL}/api/course-reports/tickets/${ticketId}`
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message || "Failed to load ticket details."
        );
      }

      setSelectedTicket(data.ticket);
      setReplyMessage("");
    } catch (err) {
      setTicketError(
        err.message || "Failed to load ticket details."
      );
    }
  };

  // Reply to an existing ticket
  const handleReplySubmit = async (e) => {
    e.preventDefault();

    if (!replyMessage.trim() || !selectedTicket) return;

    setReplySubmitting(true);
    setTicketError("");

    try {
      const response = await fetch(
        `${API_BASE_URL}/api/course-reports/tickets/${selectedTicket.id}/messages`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            message: replyMessage.trim(),
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message || "Failed to send reply."
        );
      }

      setReplyMessage("");

      await openTicket(selectedTicket.id);
      await loadTickets();
    } catch (err) {
      setTicketError(
        err.message || "Failed to send reply."
      );
    } finally {
      setReplySubmitting(false);
    }
  };

  // Certificate report validation
  const validate = () => {
    const errors = {};

    if (!form.email.trim()) {
      errors.email = "Email is required.";
    } else if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)
    ) {
      errors.email = "Please enter a valid email address.";
    }

    if (!form.phone.trim()) {
      errors.phone = "Phone number is required.";
    } else if (
      !/^\+?[0-9\s\-()]{7,15}$/.test(form.phone.trim()) ||
      (form.phone.trim().match(/\d/g) || []).length < 10
    ) {
      errors.phone =
        "Please enter a valid phone number (min. 10 digits).";
    }

    if (!form.description.trim()) {
      errors.description = "Please describe your complaint.";
    } else if (form.description.trim().length < 20) {
      errors.description =
        "Description must be at least 20 characters.";
    }

    return errors;
  };

  // Certificate report submission
  const handleSubmit = async (e) => {
    e.preventDefault();

    const errors = validate();
    setFieldErrors(errors);

    if (Object.keys(errors).length) {
      return;
    }

    setSubmitting(true);
    setError("");

    try {
      const token = localStorage.getItem("token");

      const response = await fetch(
        `${API_BASE_URL}/api/course-reports`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            reportType: "certificate",
            subType: "certificate_complaint",
            description: form.description,
            email: form.email,
            phone: form.phone,
            courseName: "Certificate Issue",
          }),
        }
      );

      if (!response.ok) {
        const data = await response.json().catch(() => null);

        throw {
          response: {
            status: response.status,
            data,
          },
          message: getErrorMessage(
            {
              response: {
                status: response.status,
                data,
              },
            },
            "Failed to submit report. Please try again."
          ),
        };
      }

      setSuccess(true);
      setForm({
        email: "",
        phone: "",
        description: "",
      });
    } catch (err) {
      setError(
        getErrorMessage(
          err,
          "Failed to submit report. Please try again."
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Certificate report success screen
  if (success) {
    return (
      <div className="min-h-[calc(100vh-5rem)] flex items-center justify-center p-6">
        <div className="bg-card border border-border rounded-3xl p-12 max-w-md w-full text-center shadow-xl">
          <div className="w-20 h-20 rounded-full bg-teal-500/10 flex items-center justify-center mx-auto mb-6">
            <CheckCircle2 className="w-10 h-10 text-teal-500" />
          </div>

          <h2 className="text-2xl font-black uppercase tracking-tight text-main mb-3">
            Report Submitted
          </h2>

          <p className="text-muted text-sm mb-8 leading-relaxed">
            Your certificate complaint has been submitted successfully.
            Our admin team will review it shortly.
          </p>

          <button
            onClick={() => setSuccess(false)}
            className="px-8 py-3 bg-teal-500 text-white rounded-2xl text-xs font-black uppercase tracking-widest hover:bg-teal-600 transition-all shadow-lg shadow-teal-500/20"
          >
            Submit Another Report
          </button>
        </div>
      </div>
    );
  }

  return (
    <main>
      <div className="p-6 md:p-10 max-w-2xl mx-auto">
        {/* Certificate Report Header */}
        {activeTab === "report" && (
          <div className="mb-10">
            <div className="flex items-center gap-4 mb-3">
              <div className="w-12 h-12 rounded-2xl bg-teal-500/10 flex items-center justify-center">
                <Flag className="w-6 h-6 text-teal-500" />
              </div>

              <div>
                <h1 className="text-2xl font-black uppercase tracking-tight text-main">
                  Report
                </h1>

                <p className="text-muted text-xs uppercase tracking-widest mt-0.5">
                  Certificate Issues
                </p>
              </div>
            </div>

            <div className="mt-5 flex items-center gap-2 px-4 py-3 bg-amber-500/10 border border-amber-500/20 rounded-2xl w-fit">
              <Award className="w-4 h-4 text-amber-500" />
              <span className="text-xs font-black uppercase tracking-widest text-amber-500">
                Certificate Report
              </span>
            </div>

            <p className="text-muted text-sm mt-5 leading-relaxed">
              Use this form to report any issues or complaints related
              to your certificates — such as incorrect details, missing
              certificates, or delivery problems. Our admin team will
              review your submission and respond promptly.
            </p>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex gap-3 mb-8">
          <button
            type="button"
            onClick={() => {
              setActiveTab("report");
              setSelectedTicket(null);
              setTicketError("");
              setTicketSuccess("");
            }}
            className={`flex-1 py-3 px-4 rounded-xl text-xs font-bold transition-all ${
              activeTab === "report"
                ? "bg-teal-500 text-white"
                : "bg-card border border-border text-muted hover:border-teal-500"
            }`}
          >
            <Flag className="w-4 h-4 inline mr-2" />
            Certificate Report
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab("tickets");
              setSelectedTicket(null);
              setTicketError("");
              setTicketSuccess("");
            }}
            className={`flex-1 py-3 px-4 rounded-xl text-xs font-bold transition-all ${
              activeTab === "tickets"
                ? "bg-teal-500 text-white"
                : "bg-card border border-border text-muted hover:border-teal-500"
            }`}
          >
            <MessageSquare className="w-4 h-4 inline mr-2" />
            Support Tickets
          </button>
        </div>

        {/* Certificate Report Form */}
        {activeTab === "report" && (
          <>
            <div className="bg-card border border-border rounded-3xl p-8 shadow-sm">
              <form
                noValidate
                onSubmit={handleSubmit}
                className="space-y-6"
              >
                {/* Email */}
                <div>
                  <label
                    htmlFor="report-email"
                    className="block text-[11px] font-black uppercase tracking-widest text-muted mb-2"
                  >
                    Email Address <span className="text-red-500">*</span>
                  </label>

                  <div className="relative">
                    <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted pointer-events-none" />

                    <input
                      type="email"
                      id="report-email"
                      required
                      aria-invalid={Boolean(fieldErrors.email)}
                      aria-describedby={
                        fieldErrors.email
                          ? "report-email-error"
                          : undefined
                      }
                      autoComplete="email"
                      name="email"
                      value={form.email}
                      onChange={handleChange}
                      placeholder="your@email.com"
                      className="w-full bg-canvas-alt border border-border rounded-2xl pl-11 pr-4 py-4 text-sm text-main placeholder:text-muted/50 focus:outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500/30 transition-all"
                    />
                  </div>

                  {fieldErrors.email && (
                    <p
                      id="report-email-error"
                      role="alert"
                      className="mt-1 text-xs text-red-500"
                    >
                      {fieldErrors.email}
                    </p>
                  )}
                </div>

                {/* Phone */}
                <div>
                  <label
                    htmlFor="report-phone"
                    className="block text-[11px] font-black uppercase tracking-widest text-muted mb-2"
                  >
                    Phone Number <span className="text-red-500">*</span>
                  </label>

                  <div className="relative">
                    <Phone className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted pointer-events-none" />

                    <input
                      type="tel"
                      id="report-phone"
                      required
                      aria-invalid={Boolean(fieldErrors.phone)}
                      aria-describedby={
                        fieldErrors.phone
                          ? "report-phone-error"
                          : undefined
                      }
                      autoComplete="tel"
                      name="phone"
                      value={form.phone}
                      onChange={handleChange}
                      placeholder="+91 98765 43210"
                      className="w-full bg-canvas-alt border border-border rounded-2xl pl-11 pr-4 py-4 text-sm text-main placeholder:text-muted/50 focus:outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500/30 transition-all"
                    />
                  </div>

                  {fieldErrors.phone && (
                    <p
                      id="report-phone-error"
                      role="alert"
                      className="mt-1 text-xs text-red-500"
                    >
                      {fieldErrors.phone}
                    </p>
                  )}
                </div>

                {/* Description */}
                <div>
                  <label
                    htmlFor="report-description"
                    className="block text-[11px] font-black uppercase tracking-widest text-muted mb-2"
                  >
                    Report <span className="text-red-500">*</span>
                  </label>

                  <div className="relative">
                    <FileText className="absolute left-4 top-4 w-4 h-4 text-muted pointer-events-none" />

                    <textarea
                      name="description"
                      id="report-description"
                      required
                      aria-invalid={Boolean(fieldErrors.description)}
                      aria-describedby={
                        fieldErrors.description
                          ? "report-description-error"
                          : undefined
                      }
                      value={form.description}
                      onChange={handleChange}
                      rows={6}
                      placeholder="Please describe your certificate issue in detail..."
                      className="w-full bg-canvas-alt border border-border rounded-2xl pl-11 pr-4 py-4 text-sm text-main placeholder:text-muted/50 focus:outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500/30 transition-all resize-none"
                    />
                  </div>

                  {fieldErrors.description && (
                    <p
                      id="report-description-error"
                      role="alert"
                      className="mt-1 text-xs text-red-500"
                    >
                      {fieldErrors.description}
                    </p>
                  )}

                  <p className="text-[10px] text-muted mt-1.5 ml-1">
                    Minimum 20 characters. Be as specific as possible.
                  </p>
                </div>

                {/* Certificate Report Error */}
                {error && (
                  <div
                    role="alert"
                    className="flex items-center gap-3 px-4 py-3 bg-red-500/10 border border-red-500/20 rounded-2xl"
                  >
                    <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
                    <p className="text-xs text-red-400 font-semibold">
                      {error}
                    </p>
                  </div>
                )}

                {/* Submit */}
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-4 bg-teal-500 text-white rounded-2xl text-xs font-black uppercase tracking-widest hover:bg-teal-600 disabled:opacity-60 disabled:cursor-not-allowed transition-all shadow-lg shadow-teal-500/20 flex items-center justify-center gap-2"
                >
                  {submitting ? (
                    <>
                      <LoadingSpinner
                        variant="compact"
                        light
                        label="Submitting report"
                      />
                      Submitting...
                    </>
                  ) : (
                    <>
                      <Flag className="w-4 h-4" />
                      Submit Report
                    </>
                  )}
                </button>
              </form>
            </div>

            {/* Note */}
            <p className="text-center text-[11px] text-muted mt-6 leading-relaxed">
              Reports are reviewed within 24–48 hours. For urgent issues,
              contact support directly.
            </p>
          </>
        )}

        {/* Support Tickets Section */}
        {activeTab === "tickets" && (
          <div className="space-y-6">
            <div>
              <h1 className="text-2xl font-black uppercase tracking-tight text-main">
                Support Tickets
              </h1>
              <p className="text-muted text-sm mt-2">
                Submit an issue and track responses from the support team.
              </p>
            </div>

            {/* Ticket Error */}
            {ticketError && (
              <div
                role="alert"
                className="flex items-center gap-3 px-4 py-3 bg-red-500/10 border border-red-500/20 rounded-2xl"
              >
                <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
                <p className="text-xs text-red-400 font-semibold">
                  {ticketError}
                </p>
              </div>
            )}

            {/* Ticket Success */}
            {ticketSuccess && (
              <div
                role="status"
                className="flex items-center gap-3 px-4 py-3 bg-green-500/10 border border-green-500/20 rounded-2xl"
              >
                <CheckCircle2 className="w-4 h-4 text-green-500" />
                <p className="text-xs text-green-500 font-semibold">
                  {ticketSuccess}
                </p>
              </div>
            )}

            {/* Create Ticket Form */}
            {!selectedTicket && (
              <div className="bg-card border border-border rounded-3xl p-6 md:p-8 shadow-sm">
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-10 h-10 rounded-xl bg-teal-500/10 flex items-center justify-center">
                    <Plus className="w-5 h-5 text-teal-500" />
                  </div>

                  <div>
                    <h2 className="text-lg font-bold text-main">
                      Create Support Ticket
                    </h2>
                    <p className="text-xs text-muted">
                      Tell us how we can help.
                    </p>
                  </div>
                </div>

                <form
                  onSubmit={handleTicketSubmit}
                  className="space-y-5"
                >
                  {/* Subject */}
                  <div>
                    <label
                      htmlFor="ticket-subject"
                      className="block text-[11px] font-black uppercase tracking-widest text-muted mb-2"
                    >
                      Subject *
                    </label>

                    <input
                      id="ticket-subject"
                      type="text"
                      required
                      minLength={3}
                      maxLength={150}
                      value={ticketForm.subject}
                      onChange={(e) =>
                        setTicketForm((prev) => ({
                          ...prev,
                          subject: e.target.value,
                        }))
                      }
                      placeholder="Enter your issue subject"
                      className="w-full bg-canvas-alt border border-border rounded-xl px-4 py-3 text-sm text-main focus:outline-none focus:border-teal-500"
                    />
                  </div>

                  {/* Category */}
                  <div>
                    <label
                      htmlFor="ticket-category"
                      className="block text-[11px] font-black uppercase tracking-widest text-muted mb-2"
                    >
                      Category *
                    </label>

                    <select
                      id="ticket-category"
                      value={ticketForm.category}
                      onChange={(e) =>
                        setTicketForm((prev) => ({
                          ...prev,
                          category: e.target.value,
                        }))
                      }
                      className="w-full bg-canvas-alt border border-border rounded-xl px-4 py-3 text-sm text-main focus:outline-none focus:border-teal-500"
                    >
                      <option value="technical">Technical Issue</option>
                      <option value="account">Account Issue</option>
                      <option value="course">Course Issue</option>
                      <option value="payment">Payment Issue</option>
                      <option value="other">Other</option>
                    </select>
                  </div>

                  {/* Priority */}
                  <div>
                    <label
                      htmlFor="ticket-priority"
                      className="block text-[11px] font-black uppercase tracking-widest text-muted mb-2"
                    >
                      Priority
                    </label>

                    <select
                      id="ticket-priority"
                      value={ticketForm.priority}
                      onChange={(e) =>
                        setTicketForm((prev) => ({
                          ...prev,
                          priority: e.target.value,
                        }))
                      }
                      className="w-full bg-canvas-alt border border-border rounded-xl px-4 py-3 text-sm text-main focus:outline-none focus:border-teal-500"
                    >
                      <option value="low">Low</option>
                      <option value="normal">Normal</option>
                      <option value="high">High</option>
                      <option value="urgent">Urgent</option>
                    </select>
                  </div>

                  {/* Message */}
                  <div>
                    <label
                      htmlFor="ticket-message"
                      className="block text-[11px] font-black uppercase tracking-widest text-muted mb-2"
                    >
                      Describe Your Issue *
                    </label>

                    <textarea
                      id="ticket-message"
                      required
                      maxLength={5000}
                      rows={5}
                      value={ticketForm.message}
                      onChange={(e) =>
                        setTicketForm((prev) => ({
                          ...prev,
                          message: e.target.value,
                        }))
                      }
                      placeholder="Explain your issue in detail..."
                      className="w-full bg-canvas-alt border border-border rounded-xl px-4 py-3 text-sm text-main resize-none focus:outline-none focus:border-teal-500"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={ticketSubmitting}
                    className="w-full py-4 bg-teal-500 text-white rounded-xl text-xs font-black uppercase tracking-widest hover:bg-teal-600 disabled:opacity-60 transition-all flex items-center justify-center gap-2"
                  >
                    {ticketSubmitting ? (
                      <>
                        <LoadingSpinner
                          variant="compact"
                          light
                          label="Creating ticket"
                        />
                        Creating Ticket...
                      </>
                    ) : (
                      <>
                        <Plus className="w-4 h-4" />
                        Submit Support Ticket
                      </>
                    )}
                  </button>
                </form>
              </div>
            )}

            {/* Selected Ticket Conversation */}
            {selectedTicket && (
              <div className="bg-card border border-border rounded-3xl p-6 shadow-sm">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedTicket(null);
                    setTicketError("");
                  }}
                  className="flex items-center gap-2 text-sm text-teal-500 font-semibold mb-6 hover:underline"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back to Tickets
                </button>

                <div className="border-b border-border pb-5 mb-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-lg font-bold text-main">
                      {selectedTicket.subject}
                    </h2>

                    <span
                      className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase ${
                        statusStyles[selectedTicket.status] ||
                        statusStyles.open
                      }`}
                    >
                      {formatStatus(selectedTicket.status)}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-3 mt-3 text-xs text-muted">
                    <span>
                      Category: {selectedTicket.category}
                    </span>
                    <span>
                      Priority: {selectedTicket.priority}
                    </span>
                    <span>
                      Created: {formatDate(selectedTicket.createdAt)}
                    </span>
                  </div>
                </div>

                <h3 className="text-sm font-bold text-main mb-4">
                  Conversation
                </h3>

                <div className="space-y-4 mb-6">
                  {(selectedTicket.messages || []).length === 0 ? (
                    <p className="text-sm text-muted">
                      No messages yet.
                    </p>
                  ) : (
                    selectedTicket.messages.map((message) => {
                      const isLearner =
                        message.senderId === selectedTicket.requesterId;

                      return (
                        <div
                          key={message.id}
                          className={`flex ${
                            isLearner ? "justify-end" : "justify-start"
                          }`}
                        >
                          <div
                            className={`max-w-[85%] rounded-2xl px-4 py-3 ${
                              isLearner
                                ? "bg-teal-500/10 border border-teal-500/20"
                                : "bg-canvas-alt border border-border"
                            }`}
                          >
                            <p className="text-[10px] font-bold uppercase text-muted mb-2">
                              {isLearner ? "You" : "Support Staff"}
                            </p>

                            <p className="text-sm text-main whitespace-pre-wrap break-words">
                              {message.message}
                            </p>

                            <p className="text-[10px] text-muted mt-2">
                              {formatDate(message.createdAt)}
                            </p>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Reply Form */}
                {selectedTicket.status !== "closed" ? (
                  <form
                    onSubmit={handleReplySubmit}
                    className="border-t border-border pt-5 space-y-3"
                  >
                    <label
                      htmlFor="ticket-reply"
                      className="block text-[11px] font-black uppercase tracking-widest text-muted"
                    >
                      Your Reply
                    </label>

                    <textarea
                      id="ticket-reply"
                      required
                      maxLength={5000}
                      rows={3}
                      value={replyMessage}
                      onChange={(e) =>
                        setReplyMessage(e.target.value)
                      }
                      placeholder="Write your reply..."
                      className="w-full bg-canvas-alt border border-border rounded-xl px-4 py-3 text-sm text-main resize-none focus:outline-none focus:border-teal-500"
                    />

                    <button
                      type="submit"
                      disabled={replySubmitting || !replyMessage.trim()}
                      className="w-full py-3 bg-teal-500 text-white rounded-xl text-xs font-bold uppercase tracking-widest hover:bg-teal-600 disabled:opacity-60 transition-all flex items-center justify-center gap-2"
                    >
                      {replySubmitting ? (
                        "Sending..."
                      ) : (
                        <>
                          <Send className="w-4 h-4" />
                          Send Reply
                        </>
                      )}
                    </button>
                  </form>
                ) : (
                  <p className="text-sm text-muted border-t border-border pt-5">
                    This ticket is closed. Replies are no longer available.
                  </p>
                )}
              </div>
            )}

            {/* Ticket History */}
            {!selectedTicket && (
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg font-bold text-main">
                    Your Ticket History
                  </h2>

                  <button
                    type="button"
                    onClick={loadTickets}
                    disabled={ticketsLoading}
                    className="text-xs text-teal-500 font-semibold hover:underline disabled:opacity-50"
                  >
                    Refresh
                  </button>
                </div>

                {ticketsLoading ? (
                  <div className="bg-card border border-border rounded-2xl p-8 text-center">
                    <LoadingSpinner label="Loading tickets" />
                    <p className="text-xs text-muted mt-3">
                      Loading your tickets...
                    </p>
                  </div>
                ) : tickets.length === 0 ? (
                  <div className="bg-card border border-border rounded-2xl p-8 text-center">
                    <MessageSquare className="w-10 h-10 text-muted mx-auto mb-3" />
                    <p className="text-sm font-semibold text-main">
                      No support tickets yet
                    </p>
                    <p className="text-xs text-muted mt-2">
                      Your submitted tickets will appear here.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {tickets.map((ticket) => (
                      <button
                        type="button"
                        key={ticket.id}
                        onClick={() => openTicket(ticket.id)}
                        className="w-full text-left bg-card border border-border rounded-2xl p-5 hover:border-teal-500 transition-all"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <h3 className="text-sm font-bold text-main">
                              {ticket.subject}
                            </h3>

                            <p className="text-xs text-muted mt-2 capitalize">
                              {ticket.category} · {ticket.priority} priority
                            </p>
                          </div>

                          <span
                            className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase ${
                              statusStyles[ticket.status] ||
                              statusStyles.open
                            }`}
                          >
                            {formatStatus(ticket.status)}
                          </span>
                        </div>

                        <div className="flex items-center justify-between mt-4 text-[10px] text-muted">
                          <span className="flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {formatDate(ticket.createdAt)}
                          </span>

                          <span className="flex items-center gap-1 text-teal-500 font-bold">
                            View Conversation
                            <MessageSquare className="w-3 h-3" />
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <FloatingAssistant />
    </main>
  );
};

export default ReportPage;
