import { useId } from 'react';

/*
  Third-party brand logos, full colour, drawn from the official marks (SVG Logos set, CC0).
  Each mark is a 0–256 viewBox SVG; gradient ids come from useId so many logos can share a page.
*/

const gid = (raw, name) => `${name}-${raw.replace(/[^a-zA-Z0-9_-]/g, '')}`;

function WhatsAppMark({ size, title = 'WhatsApp' }) {
  const raw = useId();
  const green = gid(raw, 'wa-green');
  const white = gid(raw, 'wa-white');
  return (
    <svg width={size} height={size} viewBox="0 0 256 258" role="img" aria-label={title}>
      <defs>
        <linearGradient id={green} x1="50%" x2="50%" y1="100%" y2="0%">
          <stop offset="0%" stopColor="#1faf38" />
          <stop offset="100%" stopColor="#60d669" />
        </linearGradient>
        <linearGradient id={white} x1="50%" x2="50%" y1="100%" y2="0%">
          <stop offset="0%" stopColor="#f9f9f9" />
          <stop offset="100%" stopColor="#fff" />
        </linearGradient>
      </defs>
      <path
        fill={`url(#${green})`}
        d="M5.463 127.456c-.006 21.677 5.658 42.843 16.428 61.499L4.433 252.697l65.232-17.104a123 123 0 0 0 58.8 14.97h.054c67.815 0 123.018-55.183 123.047-123.01c.013-32.867-12.775-63.773-36.009-87.025c-23.23-23.25-54.125-36.061-87.043-36.076c-67.823 0-123.022 55.18-123.05 123.004"
      />
      <path
        fill={`url(#${white})`}
        d="M1.07 127.416c-.007 22.457 5.86 44.38 17.014 63.704L0 257.147l67.571-17.717c18.618 10.151 39.58 15.503 60.91 15.511h.055c70.248 0 127.434-57.168 127.464-127.423c.012-34.048-13.236-66.065-37.3-90.15C194.633 13.286 162.633.014 128.536 0C58.276 0 1.099 57.16 1.071 127.416m40.24 60.376l-2.523-4.005c-10.606-16.864-16.204-36.352-16.196-56.363C22.614 69.029 70.138 21.52 128.576 21.52c28.3.012 54.896 11.044 74.9 31.06c20.003 20.018 31.01 46.628 31.003 74.93c-.026 58.395-47.551 105.91-105.943 105.91h-.042c-19.013-.01-37.66-5.116-53.922-14.765l-3.87-2.295l-40.098 10.513z"
      />
      <path
        fill="#fff"
        d="M96.678 74.148c-2.386-5.303-4.897-5.41-7.166-5.503c-1.858-.08-3.982-.074-6.104-.074c-2.124 0-5.575.799-8.492 3.984c-2.92 3.188-11.148 10.892-11.148 26.561s11.413 30.813 13.004 32.94c1.593 2.123 22.033 35.307 54.405 48.073c26.904 10.609 32.379 8.499 38.218 7.967c5.84-.53 18.844-7.702 21.497-15.139c2.655-7.436 2.655-13.81 1.859-15.142c-.796-1.327-2.92-2.124-6.105-3.716s-18.844-9.298-21.763-10.361c-2.92-1.062-5.043-1.592-7.167 1.597c-2.124 3.184-8.223 10.356-10.082 12.48c-1.857 2.129-3.716 2.394-6.9.801c-3.187-1.598-13.444-4.957-25.613-15.806c-9.468-8.442-15.86-18.867-17.718-22.056c-1.858-3.184-.199-4.91 1.398-6.497c1.431-1.427 3.186-3.719 4.78-5.578c1.588-1.86 2.118-3.187 3.18-5.311c1.063-2.126.531-3.986-.264-5.579c-.798-1.593-6.987-17.343-9.819-23.64"
      />
    </svg>
  );
}

function InstagramMark({ size, title = 'Instagram' }) {
  const raw = useId();
  const grad = gid(raw, 'ig');
  return (
    <svg width={size} height={size} viewBox="0 0 256 256" role="img" aria-label={title}>
      <defs>
        {/* Instagram's official gradient: yellow at the bottom-left through orange and pink to purple. */}
        <radialGradient id={grad} cx="26%" cy="108%" r="140%">
          <stop offset="0%" stopColor="#ffd600" />
          <stop offset="10%" stopColor="#ffd600" />
          <stop offset="50%" stopColor="#ff0100" />
          <stop offset="75%" stopColor="#d800b9" />
          <stop offset="100%" stopColor="#7638fa" />
        </radialGradient>
      </defs>
      <path
        fill={`url(#${grad})`}
        d="M128 23.064c34.177 0 38.225.13 51.722.745c12.48.57 19.258 2.655 23.769 4.408c5.974 2.322 10.238 5.096 14.717 9.575s7.253 8.743 9.575 14.717c1.753 4.511 3.838 11.289 4.408 23.768c.615 13.498.745 17.546.745 51.723s-.13 38.226-.745 51.723c-.57 12.48-2.655 19.257-4.408 23.768c-2.322 5.974-5.096 10.239-9.575 14.718s-8.743 7.253-14.717 9.574c-4.511 1.753-11.289 3.839-23.769 4.408c-13.495.616-17.543.746-51.722.746s-38.228-.13-51.723-.746c-12.48-.57-19.257-2.655-23.768-4.408c-5.974-2.321-10.239-5.095-14.718-9.574c-4.479-4.48-7.253-8.744-9.574-14.718c-1.753-4.51-3.839-11.288-4.408-23.768c-.616-13.497-.746-17.545-.746-51.723s.13-38.225.746-51.722c.57-12.48 2.655-19.258 4.408-23.769c2.321-5.974 5.095-10.238 9.574-14.717c4.48-4.48 8.744-7.253 14.718-9.575c4.51-1.753 11.288-3.838 23.768-4.408c13.497-.615 17.545-.745 51.723-.745M128 0C93.237 0 88.878.147 75.226.77c-13.625.622-22.93 2.786-31.071 5.95c-8.418 3.271-15.556 7.648-22.672 14.764S9.991 35.738 6.72 44.155C3.555 52.297 1.392 61.602.77 75.226C.147 88.878 0 93.237 0 128s.147 39.122.77 52.774c.622 13.625 2.785 22.93 5.95 31.071c3.27 8.417 7.647 15.556 14.763 22.672s14.254 11.492 22.672 14.763c8.142 3.165 17.446 5.328 31.07 5.95c13.653.623 18.012.77 52.775.77s39.122-.147 52.774-.77c13.624-.622 22.929-2.785 31.07-5.95c8.418-3.27 15.556-7.647 22.672-14.763s11.493-14.254 14.764-22.672c3.164-8.142 5.328-17.446 5.95-31.07c.623-13.653.77-18.012.77-52.775s-.147-39.122-.77-52.774c-.622-13.624-2.786-22.929-5.95-31.07c-3.271-8.418-7.648-15.556-14.764-22.672S220.262 9.99 211.845 6.72c-8.142-3.164-17.447-5.328-31.071-5.95C167.122.147 162.763 0 128 0m0 62.27c-36.302 0-65.73 29.43-65.73 65.73s29.428 65.73 65.73 65.73c36.301 0 65.73-29.428 65.73-65.73c0-36.301-29.429-65.73-65.73-65.73m0 108.397c-23.564 0-42.667-19.103-42.667-42.667S104.436 85.333 128 85.333s42.667 19.103 42.667 42.667s-19.103 42.667-42.667 42.667m83.686-110.994c0 8.484-6.876 15.36-15.36 15.36s-15.36-6.876-15.36-15.36s6.877-15.36 15.36-15.36s15.36 6.877 15.36 15.36"
      />
    </svg>
  );
}

function MessengerMark({ size, title = 'Messenger' }) {
  const raw = useId();
  const grad = gid(raw, 'fbm');
  return (
    <svg width={size} height={size} viewBox="0 0 256 256" role="img" aria-label={title}>
      <defs>
        <radialGradient id={grad} cx="19.247%" cy="99.465%" r="108.96%" fx="19.247%" fy="99.465%">
          <stop offset="0%" stopColor="#09f" />
          <stop offset="60.975%" stopColor="#a033ff" />
          <stop offset="93.482%" stopColor="#ff5280" />
          <stop offset="100%" stopColor="#ff7061" />
        </radialGradient>
      </defs>
      <path
        fill={`url(#${grad})`}
        d="M128 0C55.894 0 0 52.818 0 124.16c0 37.317 15.293 69.562 40.2 91.835c2.09 1.871 3.352 4.493 3.438 7.298l.697 22.77c.223 7.262 7.724 11.988 14.37 9.054L84.111 243.9a10.22 10.22 0 0 1 6.837-.501c11.675 3.21 24.1 4.92 37.052 4.92c72.106 0 128-52.818 128-124.16S200.106 0 128 0"
      />
      <path
        fill="#fff"
        d="m51.137 160.47l37.6-59.653c5.98-9.49 18.788-11.853 27.762-5.123l29.905 22.43a7.68 7.68 0 0 0 9.252-.027l40.388-30.652c5.39-4.091 12.428 2.36 8.82 8.085l-37.6 59.654c-5.981 9.489-18.79 11.852-27.763 5.122l-29.906-22.43a7.68 7.68 0 0 0-9.25.027l-40.39 30.652c-5.39 4.09-12.427-2.36-8.818-8.085"
      />
    </svg>
  );
}

function FacebookMark({ size, title = 'Facebook' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 256 256" role="img" aria-label={title}>
      <path
        fill="#1877f2"
        d="M256 128C256 57.308 198.692 0 128 0S0 57.308 0 128c0 63.888 46.808 116.843 108 126.445V165H75.5v-37H108V99.8c0-32.08 19.11-49.8 48.348-49.8C170.352 50 185 52.5 185 52.5V84h-16.14C152.959 84 148 93.867 148 103.99V128h35.5l-5.675 37H148v89.445c61.192-9.602 108-62.556 108-126.445"
      />
      <path
        fill="#fff"
        d="m177.825 165l5.675-37H148v-24.01C148 93.866 152.959 84 168.86 84H185V52.5S170.352 50 156.347 50C127.11 50 108 67.72 108 99.8V128H75.5v37H108v89.445A129 129 0 0 0 128 256a129 129 0 0 0 20-1.555V165z"
      />
    </svg>
  );
}

function TikTokMark({ size, title = 'TikTok' }) {
  // The middle layer is black in the official mark; currentColor keeps it visible in dark mode.
  return (
    <svg width={Math.round(size * 0.89)} height={size} viewBox="0 0 256 290" role="img" aria-label={title}>
      <path
        fill="#ff004f"
        d="M189.72 104.421c18.678 13.345 41.56 21.197 66.273 21.197v-47.53a67 67 0 0 1-13.918-1.456v37.413c-24.711 0-47.59-7.851-66.272-21.195v96.996c0 48.523-39.356 87.855-87.9 87.855c-18.113 0-34.949-5.473-48.934-14.86c15.962 16.313 38.222 26.432 62.848 26.432c48.548 0 87.905-39.332 87.905-87.857v-96.995zm17.17-47.952c-9.546-10.423-15.814-23.893-17.17-38.785v-6.113h-13.189c3.32 18.927 14.644 35.097 30.358 44.898M69.673 225.607a40 40 0 0 1-8.203-24.33c0-22.192 18.001-40.186 40.21-40.186a40.3 40.3 0 0 1 12.197 1.883v-48.593c-4.61-.631-9.262-.9-13.912-.801v37.822a40.3 40.3 0 0 0-12.203-1.882c-22.208 0-40.208 17.992-40.208 40.187c0 15.694 8.997 29.281 22.119 35.9"
      />
      <path
        fill="currentColor"
        d="M175.803 92.849c18.683 13.344 41.56 21.195 66.272 21.195V76.631c-13.794-2.937-26.005-10.141-35.186-20.162c-15.715-9.802-27.038-25.972-30.358-44.898h-34.643v189.843c-.079 22.132-18.049 40.052-40.21 40.052c-13.058 0-24.66-6.221-32.007-15.86c-13.12-6.618-22.118-20.206-22.118-35.898c0-22.193 18-40.187 40.208-40.187c4.255 0 8.356.662 12.203 1.882v-37.822c-47.692.985-86.047 39.933-86.047 87.834c0 23.912 9.551 45.589 25.053 61.428c13.985 9.385 30.82 14.86 48.934 14.86c48.545 0 87.9-39.335 87.9-87.857z"
      />
      <path
        fill="#00f2ea"
        d="M242.075 76.63V66.516a66.3 66.3 0 0 1-35.186-10.047a66.47 66.47 0 0 0 35.186 20.163M176.53 11.57a68 68 0 0 1-.728-5.457V0h-47.834v189.845c-.076 22.13-18.046 40.05-40.208 40.05a40.06 40.06 0 0 1-18.09-4.287c7.347 9.637 18.949 15.857 32.007 15.857c22.16 0 40.132-17.918 40.21-40.05V11.571zM99.966 113.58v-10.769a89 89 0 0 0-12.061-.818C39.355 101.993 0 141.327 0 189.845c0 30.419 15.467 57.227 38.971 72.996c-15.502-15.838-25.053-37.516-25.053-61.427c0-47.9 38.354-86.848 86.048-87.833"
      />
    </svg>
  );
}

const MARKS = {
  whatsapp: WhatsAppMark,
  instagram: InstagramMark,
  messenger: MessengerMark,
  facebook: FacebookMark,
  tiktok: TikTokMark,
};
const markFor = (channel) => MARKS[channel] || InstagramMark;

/**
 * The full-colour brand logo for a channel.
 * `tile`: the logo centred on a white rounded square with a hairline border, like an app icon
 * (size = the tile's size).
 */
export function ChannelLogo({ channel, size = 18, className = '', tile = false }) {
  const Mark = markFor(channel);
  if (tile) {
    return (
      <span
        className={`inline-grid shrink-0 place-items-center rounded-[28%] border border-border bg-surface text-primary ${className}`}
        style={{ width: size, height: size }}
      >
        <Mark size={Math.round(size * 0.62)} />
      </span>
    );
  }
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center text-primary ${className}`}
      style={{ width: size, height: size }}
    >
      <Mark size={size} />
    </span>
  );
}

// Badge diameter in px for each size.
const SIZES = { xs: 14, sm: 16, md: 20, lg: 24 };

/**
 * The channel's logo on a small white disc — used on the corner of customer avatars.
 * `ring`: an outline in the page colour so the disc stays distinct where it overlaps the avatar.
 */
export default function ChannelBadge({ channel, size = 'sm', ring = false }) {
  const px = SIZES[size] || SIZES.sm;
  const Mark = markFor(channel);
  return (
    <span
      className={`inline-grid shrink-0 place-items-center rounded-full bg-white text-black shadow-[0_0_0_0.5px_rgb(0_0_0/0.12)] ${ring ? 'ring-2 ring-surface' : ''}`}
      style={{ width: px, height: px }}
    >
      <Mark size={Math.round(px * 0.7)} />
    </span>
  );
}
