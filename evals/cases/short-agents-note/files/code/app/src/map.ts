/** Static map pictures come from our tile proxy: /map.png?lat=…&lng=…&zoom=…, always 640 by 400. */
export const WIDTH = 640;
export const HEIGHT = 400;
const ZOOM = 15;

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export interface Place {
	lat: number;
	lng: number;
	label: string;
}

export function mapHtml({ lat, lng, label }: Place): string {
	return `<figure class="map"><img src="/map.png?lat=${lat}&amp;lng=${lng}&amp;zoom=${ZOOM}" width="${WIDTH}" height="${HEIGHT}" alt=""><span class="pin" style="left:50%;top:50%">${escape(label)}</span></figure>`;
}
