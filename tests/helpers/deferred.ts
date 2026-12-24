export function deferred<T>() {
	let resolve!: (value: T) => void;
	let reject!: (error: Error) => void;
	const promise = new Promise<T>((done, fail) => {
		reject = fail;
		resolve = done;
	});
	return { promise, resolve, reject };
}
