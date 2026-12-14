import { GenericContainer } from 'testcontainers';

type Mail = { subject: string; text: string };

// A throwaway Mailpit; messages() reads what its SMTP port received, through its HTTP API.
export async function startMailpit(): Promise<{
  smtpUrl: string;
  messages: (to: string) => Promise<Mail[]>;
  stop: () => Promise<void>;
}> {
  const container = await new GenericContainer('axllent/mailpit:v1.35')
    .withExposedPorts(1025, 8025)
    .start();
  const api = `http://${container.getHost()}:${container.getMappedPort(8025)}/api/v1`;
  return {
    smtpUrl: `smtp://${container.getHost()}:${container.getMappedPort(1025)}`,
    async messages(to) {
      const found = (await (
        await fetch(`${api}/search?query=${encodeURIComponent(`to:${to}`)}`)
      ).json()) as { messages: { ID: string }[] };
      return Promise.all(
        found.messages.map(async ({ ID }) => {
          const message = (await (
            await fetch(`${api}/message/${ID}`)
          ).json()) as { Subject: string; Text: string };
          return { subject: message.Subject, text: message.Text };
        }),
      );
    },
    stop: async () => {
      await container.stop();
    },
  };
}
