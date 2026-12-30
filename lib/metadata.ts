import { spawn } from 'node:child_process';
import { DefaultExiftoolArgs, ExifTool, exiftool } from 'exiftool-vendored';

// Dynamic resolution of vendored Perl files is unavailable in Next's standalone bundle.
const binary = process.env.IWANT_EXIFTOOL_PATH;
const writer = binary
  ? new ExifTool({
      exiftoolPath: binary,
      // The default factory opens a console over the desktop app on Windows.
      ...(process.platform === 'win32' && {
        processFactory: () => spawn(binary, DefaultExiftoolArgs, {
          windowsHide: true,
          env: {
            LANG: 'C', NODE_ENV: process.env.NODE_ENV, SystemRoot: process.env.SystemRoot,
            TEMP: process.env.TEMP, TMP: process.env.TMP,
          },
        }),
      }),
    })
  : exiftool;

function coordinates(location?: string) {
  const match = location?.match(/(-?\d+\.?\d*),\s*(-?\d+\.?\d*)\s*$/);
  if (!match) return;
  const latitude = Number(match[1]);
  const longitude = Number(match[2]);
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return;
  // Snapchat uses a pair of zeroes for an unknown location. Either axis
  // on its own can legitimately be zero.
  if (latitude === 0 && longitude === 0) return;
  return { GPSLatitude: latitude, GPSLongitude: longitude };
}

// EXIF stores a wall clock plus an offset. QuickTime's numeric dates use UTC.
// Derive the actual offset for this instant, including daylight-saving changes.
export async function writeMetadata(filePath: string, date: Date, zone: string, location?: string) {
  const utc = date.toISOString().slice(0, 19).replace(/-/g, ':').replace('T', ' ');
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone, timeZoneName: 'longOffset', hour: '2-digit',
  }).formatToParts(date);
  const offset = parts.find(p => p.type === 'timeZoneName')?.value.replace('GMT', '') || '+00:00';
  const minutes = (Number(offset.slice(1, 3)) * 60 + Number(offset.slice(4))) * (offset.startsWith('-') ? -1 : 1);
  const wallTime = new Date(date.getTime() + minutes * 60000).toISOString().slice(0, 19).replace(/-/g, ':').replace('T', ' ');
  const gps = coordinates(location);
  const tags = filePath.endsWith('.mp4')
    ? {
        'QuickTime:CreateDate': utc, 'QuickTime:ModifyDate': utc,
        TrackCreateDate: utc, TrackModifyDate: utc, MediaCreateDate: utc, MediaModifyDate: utc,
        'UserData:DateTimeOriginal': wallTime + offset, 'Keys:CreationDate': wallTime + offset,
        ...(gps && { 'Keys:GPSCoordinates': gps.GPSLatitude + ' ' + gps.GPSLongitude }),
      }
    : { AllDates: wallTime, OffsetTimeOriginal: offset, OffsetTimeDigitized: offset, OffsetTime: offset };
  const result = await writer.write(filePath, { ...tags, ...gps }, { writeArgs: ['-overwrite_original'] });
  if (!result.updated && !result.unchanged) throw new Error('Could not update metadata.');
}
