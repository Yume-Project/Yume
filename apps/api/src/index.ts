import { createApp } from "./app.js";

const port = Number(process.env.PORT ?? 3000);
const server = createApp().listen(port, () => {
  const address = server.address();
  console.info(
    JSON.stringify({
      event: "api_listening",
      port: address && typeof address === "object" ? address.port : port,
      commit: process.env.RENDER_GIT_COMMIT ?? process.env.GIT_COMMIT_SHA,
    }),
  );
});
