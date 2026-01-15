import { exiftool } from 'exiftool-vendored';
import { parseISO } from 'date-fns';

export async function writeMetadata(filePath: string, dateStr: string, locationStr?: string): Promise<void> {
  try {
    const date = parseISO(dateStr);
    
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

    // parse location "latitude, longitude"
    if (locationStr && locationStr.includes(',')) {
      const [lat, lon] = locationStr.split(',').map(s => parseFloat(s.trim()));
      if (!isNaN(lat) && !isNaN(lon)) {
        tags.GPSLatitude = lat;
        tags.GPSLongitude = lon;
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
