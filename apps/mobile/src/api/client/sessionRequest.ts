export const managedSession = (value: string | null) => !!value?.startsWith('firebase-session:');
export async function sessionRequest<T>(
  getToken: (force: boolean) => Promise<string>,
  send: (token: string) => Promise<T>,
  unauthorized: (error: unknown) => boolean,
) {
  const first = await getToken(false);
  try { return await send(first); }
  catch (error) {
    if (!unauthorized(error)) throw error;
    const current = await getToken(false);
    return send(current === first ? await getToken(true) : current);
  }
}
