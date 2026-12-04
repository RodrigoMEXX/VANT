import exampleUrl from '../../assets/workout-sharing/example-photo.jpg'

let pending

/** Local example used exclusively to preview photo templates. */
export function loadExamplePhoto() {
  if (!pending) {
    pending = new Promise((resolve, reject) => {
      const image = new Image()
      image.onload = () => resolve({ image, width: image.naturalWidth, height: image.naturalHeight })
      image.onerror = () => reject(new Error('example photo'))
      image.src = exampleUrl
    }).catch(error => {
      pending = null
      throw error
    })
  }
  return pending
}
