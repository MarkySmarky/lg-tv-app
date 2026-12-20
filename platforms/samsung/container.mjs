// Samsung's own tools (Tizen CLI + sdb) run inside this container image, so nobody installs the
// 11 GB Tizen Studio. Pinned by digest: the image can't change under us.
// Source: https://github.com/vitalets/docker-tizen-webos-sdk (tag 3.0, Tizen CLI 5.5, amd64 only).
export const IMAGE = 'vitalets/tizen-webos-sdk@sha256:c3856acbc93a2019434941c6f1a535cb0a801d77d3a2308136c2985d99356b29';
export const SCRIPT = new URL('./container.sh', import.meta.url).pathname;
export const APP_ID = 'LiveTVapp1.LiveTV';
