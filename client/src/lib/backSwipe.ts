let ownBack = false

/** The header's back button calls this right before going back: that one has no system animation, so ours plays. */
export const animateNextBack = () => {
  ownBack = true
}

// Any other "back" is the iOS edge swipe (or a browser button). The system has already animated it,
// and the router would replay the link's view transition on top: index.css turns it off while this attribute is set.
window.addEventListener('popstate', () => {
  const root = document.documentElement
  if (!ownBack) {
    root.dataset.nativeBack = ''
    setTimeout(() => delete root.dataset.nativeBack, 500)
  }
  ownBack = false
})
