import React, { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import Modal from "../components/common/Modal";
import ReportModal from "../components/common/ReportModal";

import "../test/mockDialog";
afterEach(cleanup);

function ModalHarness() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button onClick={() => setOpen(true)}>Open dialog</button>
      <Modal open={open} onClose={() => setOpen(false)} labelledBy="test-modal-title">
        <h2 id="test-modal-title">Test dialog</h2>
        <button>First action</button>
        <button>Last action</button>
      </Modal>
      <button>Background action</button>
    </>
  );
}

describe("Modal", () => {
  it("opens as a named dialog and closes on a cancel request", () => {
    render(<ModalHarness />);

    fireEvent.click(screen.getByRole("button", { name: "Open dialog" }));

    const dialog = screen.getByRole("dialog", { name: "Test dialog" });
    expect(dialog.open).toBe(true);

    const cancelEvent = new Event("cancel", { cancelable: true });

    fireEvent(dialog, cancelEvent);

    expect(cancelEvent.defaultPrevented).toBe(true);
    expect(dialog.open).toBe(false);
  });

  it("reports the report dropdown expanded state to assistive technology", () => {
    const setReportType = () => {};
    const setSelectedCourse = () => {};
    const setSubType = () => {};

    render(
      <ReportModal
        show
        onClose={() => {}}
        onSubmit={() => {}}
        reportText=""
        setReportText={() => {}}
        reportType="Select Issue Type"
        setReportType={setReportType}
        enrolledCourses={[]}
        subType=""
        setSubType={setSubType}
        selectedCourse=""
        setSelectedCourse={setSelectedCourse}
        loading={false}
      />,
    );

    const issueTypeButton = screen.getByRole("button", {
      name: /issue type/i,
    });
    expect(issueTypeButton.getAttribute("aria-haspopup")).toBe("listbox");
    expect(issueTypeButton.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(issueTypeButton);
    expect(issueTypeButton.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("listbox")).toBeTruthy();
  });
});
