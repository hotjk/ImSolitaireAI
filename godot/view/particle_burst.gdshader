shader_type canvas_item;
render_mode unshaded;

uniform vec4 burst_color : source_color = vec4(1.0);

void fragment() {
	vec4 tex = texture(TEXTURE, UV);
	COLOR = vec4(tex.rgb * burst_color.rgb, tex.a * burst_color.a);
}
