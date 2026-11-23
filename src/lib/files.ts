/** Opens the system file picker. Call from a click or tap. Resolves with no files when cancelled. */
export function pickFiles(accept: string, multiple = false): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.hidden = true;
    if (accept) input.accept = accept;
    input.multiple = multiple;
    const done = (files: File[]) => {
      input.remove();
      resolve(files);
    };
    input.addEventListener('change', () => done([...(input.files ?? [])]));
    input.addEventListener('cancel', () => done([]));
    document.body.append(input);
    input.click();
  });
}

/** Activity files: no `accept`, as phones grey out .fit files whose type they do not know. */
export const ACTIVITY_ACCEPT = '';

export const isActivityFile = (f: File): boolean => /\.(fit|gpx|tcx|zip)$/i.test(f.name);
