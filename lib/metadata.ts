import { exiftool } from 'exiftool-vendored';
import { parseISO } from 'date-fns';

// Increase max listeners to prevent warnings in dev mode when reloading
if (process.getMaxListeners() < 20) {
  process.setMaxListeners(20);
}

export async function writeMetadata(filePath: string, dateStr: string, locationStr?: string): Promise<void> {
  try {
    if (!dateStr || typeof dateStr !== 'string') {
      console.warn(`Invalid date string for metadata: ${dateStr}`);
      return;
    }

    let date: Date;
    try {
      date = parseISO(dateStr);
      if (isNaN(date.getTime())) {
        console.warn(`Invalid date format for metadata: ${dateStr}`);
        return;
      }
    } catch (e) {
      console.warn(`Failed to parse date for metadata: ${dateStr}`, e);
      return;
    }
    
    // ExifTool expects format: "YYYY:MM:DD HH:MM:SS"
    // We convert the ISO string (UTC) to this format.
    const iso = date.toISOString();
    const exifDate = iso.slice(0, 19).replace(/-/g, ':').replace('T', ' ');
    
    // construct tags object
    const tags: Record<string, string | number> = {
      AllDates: exifDate,
      DateTimeOriginal: exifDate,
      CreateDate: exifDate,
      FileModifyDate: exifDate, // Also update the file system modification time
    };

    // parse location - handles both "lat, lon" and "Latitude, Longitude: lat, lon" formats
    if (locationStr && typeof locationStr === 'string' && locationStr.includes(',')) {
      try {
        // extract coordinates from "Latitude, Longitude: lat, lon" format if present
        const coordMatch = locationStr.match(/(-?\d+\.?\d*),\s*(-?\d+\.?\d*)$/);
        if (coordMatch) {
          const lat = parseFloat(coordMatch[1]);
          const lon = parseFloat(coordMatch[2]);
          if (!isNaN(lat) && !isNaN(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
            tags.GPSLatitude = lat;
            tags.GPSLongitude = lon;
          } else {
            console.warn(`Invalid GPS coordinates: ${locationStr}`);
          }
        } else {
          // fallback to original parsing for simple "lat, lon" format
          const parts = locationStr.split(',').map(s => parseFloat(s.trim()));
          if (parts.length >= 2) {
            const lat = parts[0];
            const lon = parts[1];
            if (!isNaN(lat) && !isNaN(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
              tags.GPSLatitude = lat;
              tags.GPSLongitude = lon;
            } else {
              console.warn(`Invalid GPS coordinates: ${locationStr}`);
            }
          }
        }
      } catch (e) {
        console.warn(`Failed to parse location: ${locationStr}`, e);
      }
    }

    await exiftool.write(filePath, tags, { writeArgs: ['-overwrite_original'] });
  } catch (error) {
    console.error(`Metadata error for ${filePath}:`, error);
    // don't fail the whole process if metadata fails
  }
}

export async function cleanupExif() {
    await exiftool.end();
}
