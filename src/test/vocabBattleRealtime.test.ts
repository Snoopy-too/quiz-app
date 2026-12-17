import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const channelMocks = {
  send: vi.fn(),
  on: vi.fn(),
  subscribe: vi.fn(),
  track: vi.fn(),
  untrack: vi.fn(),
  presenceState: vi.fn(),
};

const removeChannelMock = vi.fn();

vi.mock("../supabaseClient", () => ({
  supabase: {
    channel: vi.fn(() => {
      channelMocks.on.mockReturnThis();
      channelMocks.subscribe.mockReturnThis();
      return channelMocks;
    }),
    removeChannel: (...args: unknown[]) => removeChannelMock(...args),
  },
}));

import { subscribeVocabBattleChannel } from "../infrastructure/vocabBattleRealtime";

describe("subscribeVocabBattleChannel reliable broadcast send", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ shouldAdvanceTime: false });
    channelMocks.track.mockResolvedValue("ok");
    channelMocks.untrack.mockResolvedValue("ok");
    channelMocks.presenceState.mockReturnValue({});
    removeChannelMock.mockResolvedValue("ok");
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("resolves on first attempt when channel.send returns ok", async () => {
    channelMocks.send.mockResolvedValueOnce("ok");

    const client = subscribeVocabBattleChannel({
      matchId: "11111111-1111-4111-8111-111111111111",
      userId: "33333333-3333-4333-8333-333333333333",
      onEvent: vi.fn(),
      onPresenceChange: vi.fn(),
    });

    await client.send({
      type: "intercept_success",
      seq: 5,
      shotId: "shot-1",
      pairId: "p-1",
      elapsedMs: 1200,
      dudAttempts: 0,
    });

    expect(channelMocks.send).toHaveBeenCalledTimes(1);
    await client.unsubscribe();
  });

  it("retries with backoff on timed out and error responses until ok", async () => {
    channelMocks.send
      .mockResolvedValueOnce("timed out")
      .mockResolvedValueOnce("error")
      .mockResolvedValueOnce("ok");

    const client = subscribeVocabBattleChannel({
      matchId: "11111111-1111-4111-8111-111111111111",
      userId: "33333333-3333-4333-8333-333333333333",
      onEvent: vi.fn(),
      onPresenceChange: vi.fn(),
    });

    const sendPromise = client.send({
      type: "intercept_success",
      seq: 61,
      shotId: "shot-iwant",
      pairId: "p-2",
      elapsedMs: 3900,
      dudAttempts: 0,
    });

    await Promise.resolve();
    expect(channelMocks.send).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(250);
    expect(channelMocks.send).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(600);
    await sendPromise;

    expect(channelMocks.send).toHaveBeenCalledTimes(3);
    await client.unsubscribe();
  });

  it("cancels pending retries immediately when unsubscribed", async () => {
    channelMocks.send.mockResolvedValue("timed out");

    const client = subscribeVocabBattleChannel({
      matchId: "11111111-1111-4111-8111-111111111111",
      userId: "33333333-3333-4333-8333-333333333333",
      onEvent: vi.fn(),
      onPresenceChange: vi.fn(),
    });

    const sendPromise = client.send({
      type: "sync_request",
      requesterRole: "host",
    });

    await Promise.resolve();
    expect(channelMocks.send).toHaveBeenCalledTimes(1);

    await client.unsubscribe();
    await sendPromise;

    await vi.advanceTimersByTimeAsync(2000);
    expect(channelMocks.send).toHaveBeenCalledTimes(1);
  });
});
