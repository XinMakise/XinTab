import { getLocalFilePathDisplay } from "@/shared/lib/linkTarget";

/**
 * 从 URL 中提取展示用站点名称。
 */
export function extractSiteName(url: string): string {
  // 本地文件没有主机名，用文件名（去掉 .html 之类的后缀）当标题；
  // 否则会被拼成 https://file:///... 解析失败，把整条路径塞进标题。
  const localPath = getLocalFilePathDisplay(url);
  if (localPath) {
    const segments = localPath.split(/[\\/]/).filter(Boolean);
    const fileName = segments.at(-1) ?? "";
    const withoutExtension = fileName.replace(/\.[a-z0-9]{1,5}$/i, "");
    return withoutExtension || fileName || localPath;
  }

  try {
    const urlWithProtocol =
      url.startsWith("http://") || url.startsWith("https://") ? url : `https://${url}`;

    const urlObj = new URL(urlWithProtocol);
    const hostname = urlObj.hostname.replace(/^www\./, "");
    const pathname = urlObj.pathname;

    if (pathname && pathname !== "/" && pathname.length > 1) {
      const pathParts = pathname.split("/").filter(Boolean);
      if (pathParts.length > 0) {
        return `${hostname}/${pathParts[0]}`;
      }
    }

    const domainParts = hostname.split(".");
    if (domainParts.length >= 2) {
      return domainParts[0];
    }

    return hostname;
  } catch {
    return url;
  }
}
