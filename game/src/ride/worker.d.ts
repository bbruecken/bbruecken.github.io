/** Vite: the worker's script, carried inside the page's one script. */
declare module '*?worker&inline' {
  const WorkerClass: new () => Worker;
  export default WorkerClass;
}
