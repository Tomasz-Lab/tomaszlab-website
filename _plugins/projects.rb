# Projects & members: attach each member's projects from `_projects/*.md` (`members:` list of
# member slugs), link collaborator entries by ID, and compute alumni ordering.
require "time"

Jekyll::Hooks.register :site, :post_read do |site|
  people = site.collections["members"].docs.to_h { |d| [File.basename(d.path, ".*"), d] }

  people.each_value do |m|
    transition = m.data["alumni_transition"]
    if transition && site.time >= Time.iso8601(transition.fetch("effective_at"))
      m.data.merge!(transition.reject { |key, _value| key == "effective_at" })
      m.data["group"] = "alumni"
    end
    m.data["projects"] = []
    m.data["resolved_project_buttons"] = Array(m.data["project_buttons"]).dup
    # Descending end_year, then ascending sequence; missing end_year sorts last.
    m.data["alumni_sort"] = format("%04d-%04d", 9999 - m.data["end_year"].to_i, (m.data["sequence"] || 999).to_i)
  end

  collaborators = Array(site.data["collaborators"]).to_h do |group|
    group["resolved_project_buttons"] = Array(group["project_buttons"]).dup
    [group["id"], group]
  end

  projects = site.collections["projects"].docs.sort_by { |p| (p.data["sequence"] || 999).to_i }
  projects.each do |project|
    slug = File.basename(project.path, ".*")
    slugs = Array(project.data["members"]).map { |m| m.is_a?(Hash) ? m["person"] : m }.compact.reject(&:empty?)
    project.data["member_docs"] = slugs.map do |member_slug|
      member = people[member_slug] or raise Jekyll::Errors::FatalException, "#{project.basename}: no member file for member '#{member_slug}'"
      if project.data["member_buttons"]
        member.data["resolved_project_buttons"] |= [slug]
      elsif !member.data["projects"].include?(project)
        member.data["projects"] << project
      end
      member
    end

    Array(project.data["collaborators"]).each do |collaborator|
      group_id = collaborator["group"]
      next unless group_id

      group = collaborators[group_id] or raise Jekyll::Errors::FatalException, "#{project.basename}: unknown collaborator group '#{group_id}'"
      group["resolved_project_buttons"] |= [slug]
    end
  end
end
