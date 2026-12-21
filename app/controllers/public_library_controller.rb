# Read-only song library a church can publish (churches.public_library, off by default).
# No sign-in. A church that has not opted in is indistinguishable from one that does not exist: 404.
class PublicLibraryController < ApplicationController
  skip_before_action :set_current_user, raise: false
  layout "public"
  before_action :set_church

  def index
    @query = params[:q]
    @songs = @church.songs.search(@query).order(:title)
  end

  def show
    @song = @church.songs.find(params[:id])
    render = Corobook::MusicianRender.new(@song, target_key: params[:key], semitones: params[:semitones].to_i,
                                                 follower_capo: params[:capo].presence)
    transposed, @capo = render.call
    @displayed_key = render.displayed_key
    @sections = Corobook::LivePosition.resolve_arrangement(transposed.sections, @song.arrangement,
                                                           append_unreferenced: true)
    @notice = Corobook::CopyrightNotice.for(@song, church_license: @church.ccli_license_number)
  end

  private

  def set_church
    @church = Church.find_by!(subdomain: params[:church_slug].to_s.downcase, public_library: true)
  end

  def render_not_found
    render file: Rails.public_path.join("404.html"), status: :not_found, layout: false
  end
end
