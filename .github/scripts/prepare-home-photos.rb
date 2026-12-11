require "date"
require "json"
require "open3"
require "tempfile"
require "yaml"

ROOT = File.expand_path("../..", __dir__)
DATA = File.join(ROOT, "_data/home_photos.yml")
FOLDERS = %w[seminars gallery].freeze
EXTENSIONS = %w[.jpg .jpeg .png .webp .gif].freeze
TIMESTAMP = /\A(\d{4})[:-](\d{2})[:-](\d{2})[ T_](\d{2})[:-](\d{2})[:-](\d{2})(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?\z/.freeze
DATED_NAME = /\A(\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2})(?:-\d+)?\z/.freeze

def capture_time(value)
  match = TIMESTAMP.match(value.to_s)
  return unless match

  DateTime.new(*match.captures.map(&:to_i))
rescue ArgumentError
  nil
end

def photo_metadata(files)
  return {} if files.empty?

  output, errors, status = Open3.capture3(
    "exiftool", "-json", "-G", "-EXIF:DateTimeOriginal", "-XMP:DateTimeOriginal",
    "-XMP:DateCreated", "-ImageWidth", "-ImageHeight", "-Orientation#", *files
  )
  abort("ExifTool could not read photo metadata: #{errors}") unless status.success?

  JSON.parse(output).to_h do |record|
    timestamp = %w[EXIF:DateTimeOriginal XMP:DateTimeOriginal XMP:DateCreated].map do |field|
      capture_time(record[field])
    end.compact.first
    width = record.find { |tag, _| tag.end_with?(":ImageWidth") }&.last
    height = record.find { |tag, _| tag.end_with?(":ImageHeight") }&.last
    orientation = record.find { |tag, _| tag.end_with?(":Orientation") }&.last
    width, height = height, width if (5..8).cover?(orientation.to_i)
    [record.fetch("SourceFile"), { date: timestamp, width: width, height: height }]
  end
rescue Errno::ENOENT
  abort("Install ExifTool to prepare Home photos.")
end

data = YAML.safe_load(File.read(DATA)) || {}
original_data = Marshal.load(Marshal.dump(data))
moves = []
FOLDERS.each do |folder|
  directory = File.join(ROOT, "assets/images/home", folder)
  files = Dir.children(directory).sort.map do |name|
    path = File.join(directory, name)
    path if EXTENSIONS.include?(File.extname(name).downcase) && File.file?(path)
  end.compact
  records = data[folder] ||= {}
  metadata = photo_metadata(files.reject do |path|
    name = File.basename(path)
    record = records.fetch(name, {})
    has_date = record["taken_at"] || DATED_NAME.match?(File.basename(name, ".*"))
    has_size = folder != "gallery" || (record["width"] && record["height"])
    has_date && has_size
  end)
  occupied = (Dir.children(directory) + records.keys).to_h { |name| [File.basename(name, ".*"), true] }

  files.each do |path|
    name = File.basename(path)
    record = records.fetch(name, {}).dup
    supplied = record["taken_at"]
    stem = File.basename(name, ".*")
    named_date = DATED_NAME.match(stem)&.[](1)
    fields = metadata.fetch(path, {})
    if folder == "gallery" && fields[:width] && fields[:height]
      record["width"] = fields[:width].to_i
      record["height"] = fields[:height].to_i
    end
    date = capture_time(supplied || named_date) || fields[:date]
    abort("Invalid capture date for #{folder}/#{name}: #{supplied}") if supplied && !date
    unless date
      warn("Capture date missing for #{folder}/#{name}; add taken_at to _data/home_photos.yml.")
      records[name] = record unless record.empty?
      next
    end

    record["taken_at"] = date.strftime("%Y-%m-%d %H:%M:%S")
    timestamp = date.strftime("%Y-%m-%d_%H-%M-%S")
    if named_date != timestamp
      extension = File.extname(name).downcase
      target_stem = timestamp
      suffix = 2
      while occupied[target_stem]
        target_stem = format("%s-%02d", timestamp, suffix)
        suffix += 1
      end
      occupied[target_stem] = true
      target = "#{target_stem}#{extension}"
      moves << [path, File.join(directory, target)]
      records.delete(name)
      name = target
    end
    records[name] = record
  end
end

completed = []
begin
  moves.each do |source, target|
    raise "Photo already exists: #{target}" if File.exist?(target)

    File.rename(source, target)
    completed << [source, target]
  end
  if data != original_data
    Tempfile.create(["home_photos", ".yml"], File.dirname(DATA)) do |metadata|
      metadata.write(YAML.dump(data))
      metadata.close
      File.chmod(File.stat(DATA).mode & 0o777, metadata.path)
      File.rename(metadata.path, DATA)
    end
  end
rescue StandardError
  completed.reverse_each { |source, target| File.rename(target, source) }
  raise
end
