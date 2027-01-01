interface StoredMessage {
   id: string;
   url: string;
   label: string;
   notBefore: number;
   createdAt: number;
   body: { wakeUp: string };
}

/** The part of QStash this app uses. Each batch is created a millisecond after the one before it. */
export class QstashStandIn {
   messages: StoredMessage[] = [];
   calls: { url: URL; method: string; headers: Headers; body: string }[] = [];
   isDown = false;
   private clock = 1_000;
   private nextId = 0;

   respond(url: URL, init?: RequestInit): Response {
      const method = init?.method ?? "GET";
      const body = typeof init?.body === "string" ? init.body : "";
      this.calls.push({ url, method, headers: new Headers(init?.headers), body });
      if (this.isDown) return Response.json({ error: "down" }, { status: 500 });
      if (method === "POST" && url.pathname === "/v2/batch") return this.publish(body);
      if (method === "DELETE" && url.pathname === "/v2/messages") return this.cancel(url.searchParams);
      const message = this.messages.find(({ id }) => url.pathname === `/v2/messages/${id}`);
      return message ? Response.json({ createdAt: message.createdAt }) : Response.json({}, { status: 404 });
   }

   private publish(body: string) {
      this.clock += 1;
      const batch = JSON.parse(body) as { destination: string; headers: Record<string, string>; body: string }[];
      const created = batch.map(({ destination, headers, body: content }) => ({
         id: `msg_${(this.nextId += 1)}`,
         url: destination,
         label: headers["Upstash-Label"] ?? "",
         notBefore: Number(headers["Upstash-Not-Before"]) * 1000,
         createdAt: this.clock,
         body: JSON.parse(content) as StoredMessage["body"],
      }));
      this.messages.push(...created);
      return Response.json(
         created.map(({ id }) => ({ messageId: id })),
         { status: 201 }
      );
   }

   private cancel(filter: URLSearchParams) {
      const until = Number(filter.get("toDate") ?? Infinity);
      const kept = this.messages.filter(({ label, createdAt }) => label !== filter.get("label") || createdAt > until);
      const cancelled = this.messages.length - kept.length;
      this.messages = kept;
      return Response.json({ cancelled }, { status: 202 });
   }
}
