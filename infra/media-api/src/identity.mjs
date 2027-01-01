export function signedInUserIdMatches(responseBody, currentUserId) {
  return typeof currentUserId === 'string'
    && currentUserId.length > 0
    && typeof responseBody?.user?.id === 'string'
    && responseBody.user.id === currentUserId;
}
