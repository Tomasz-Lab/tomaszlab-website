# Projects & members: attach each member's projects from `_projects/*.md` (`members:` list of
# member slugs) and compute `alumni_sort` so alumni sort by departure year (most recent first).
Jekyll::Hooks.register :site, :post_read do |site|
  people = site.collections["members"].docs.to_h { |d| [File.basename(d.path, ".*"), d] }

  people.each_value do |m|
    m.data["projects"] = []
    # Descending end_year, then ascending sequence; missing end_year sorts last.
    m.data["alumni_sort"] = format("%04d-%04d", 9999 - m.data["end_year"].to_i, (m.data["sequence"] || 999).to_i)
  end

  projects = site.collections["projects"].docs.sort_by { |p| (p.data["sequence"] || 999).to_i }
  projects.each do |project|
    slugs = Array(project.data["members"]).map { |m| m.is_a?(Hash) ? m["person"] : m }.compact.reject(&:empty?)
    project.data["member_docs"] = slugs.map do |slug|
      member = people[slug] or raise Jekyll::Errors::FatalException, "#{project.basename}: no member file for member '#{slug}'"
      member.data["projects"] << project unless member.data["projects"].include?(project)
      member
    end
  end
end
