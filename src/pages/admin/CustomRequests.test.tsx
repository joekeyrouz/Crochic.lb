// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type ReviewInput = {
  id: number;
  status: "accepted" | "rejected";
  quotedPrice?: number;
};

const mocks = vi.hoisted(() => ({
  useCustomRequestsQuery: vi.fn(),
  useReviewMutation: vi.fn(),
  invalidate: vi.fn(),
}));

vi.mock("@/providers/trpc-client", () => ({
  trpc: {
    admin: {
      customRequests: { useQuery: mocks.useCustomRequestsQuery },
      reviewCustomRequest: { useMutation: mocks.useReviewMutation },
    },
    useUtils: () => ({
      admin: { customRequests: { invalidate: mocks.invalidate } },
    }),
  },
}));

import AdminCustomRequests from "./CustomRequests";

afterEach(cleanup);

describe("admin custom requests", () => {
  beforeEach(() => {
    mocks.useCustomRequestsQuery.mockReturnValue({
      data: [
        {
          id: 17,
          description: "A hand-crocheted test request.",
          preferredColor: null,
          preferredSize: null,
          quantity: 1,
          photoUrl: "https://example.test/request.png",
          status: "pending",
          createdAt: new Date("2026-01-01T00:00:00.000Z"),
          quotedPrice: null,
          customer: { name: "QA Customer", email: "qa@example.test" },
        },
      ],
      isLoading: false,
      error: null,
    });
    mocks.useReviewMutation.mockImplementation(
      (options: {
        onSuccess: (result: { success: boolean }, input: ReviewInput) => void;
      }) => ({
        isPending: false,
        mutate: (input: ReviewInput) =>
          options.onSuccess({ success: true }, input),
      }),
    );
  });

  it("shows a success alert after a request is accepted", async () => {
    const user = userEvent.setup();
    render(<AdminCustomRequests />);

    await user.type(screen.getByPlaceholderText("Enter price"), "25");
    await user.click(screen.getByRole("button", { name: "Accept Request" }));

    expect(screen.getByText("Request Updated")).toBeTruthy();
    expect(screen.getByText("Request #17 has been accepted.")).toBeTruthy();
    expect(mocks.invalidate).toHaveBeenCalled();
  });
});
