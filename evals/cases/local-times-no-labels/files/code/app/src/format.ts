export const formatDay = (date: Date) => date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

export const formatTime = (date: Date) => date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

export const formatLength = (start: Date, end: Date) => {
	const minutes = Math.round((end.getTime() - start.getTime()) / 60_000), h = Math.floor(minutes / 60), m = minutes % 60;
	return [h && `${h}h`, m && `${m}m`].filter(Boolean).join(" ");
};
