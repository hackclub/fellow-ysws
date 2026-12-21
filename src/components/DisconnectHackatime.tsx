/** The way to take Hackatime access back. Rendered only for someone whose access we hold. */
export function DisconnectHackatime({ action, className }: { action: () => Promise<void>; className?: string }) {
  return (
    <form action={action} className={className}>
      <button className="text-link" type="submit" title="We stop reading your time in the background. Hours already counted stay.">
        Disconnect Hackatime
      </button>
    </form>
  );
}
