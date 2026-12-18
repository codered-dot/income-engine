# Follow-Up Cadence Policy & Legacy Disposition

- **Wait Window:** Minimum **72 hours** (`3 days`) after initial send; maximum **336 hours** (`14 days`). After 14 days with 0 replies, transition deal cleanly to `EXPIRED_NO_REPLY` / `CLOSED_LOST`.
- **Max Count:** Hard cap **1** follow-up per prospect unless the buyer replies directly.
- **Same-Thread Requirement:** Email follow-ups MUST reply inside `originalThreadId` with `inReplyToMessageId === originalMessageId` and `Re:` subject threading. Never open a disconnected second thread.
- **Promise Lock:** If initial copy promises `"no follow-up"`, follow-up capability is permanently disabled (`FINALITY_PROMISE_BROKEN`).
- **Legacy Disposition (`E01-FU1`, `E02-FU1`):** Both already received 1 follow-up (`< 3h`, new thread); `maxFollowUpsReached = true`, zero further outreach permitted.
