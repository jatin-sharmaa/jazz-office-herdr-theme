#!/usr/bin/perl
# The chat's reader (office/chat.js): a Claude Code session transcript, cut
# down to what the chat shows. Transcript lines can be megabytes (whole file
# reads, request blobs), so only this script sees them: it prints one short
# JSON object per line. macOS ships perl with JSON::PP.
#
#   read <status dir> <terminal> <folder> <offset> <last path> [<path>] [<shared>]
#     The terminal's transcript (the office hook's note in
#     <status dir>/sessions/<terminal>.txt, else the newest one for the folder
#     unless <shared> says another Claude agent works there, or <path> when
#     given), from <offset>: a head line, then the events. A
#     first read (offset 0, or another file) takes at most the last 3 MB.
#   list <folder>
#     The folder's sessions, newest first: path, mtime, title.
#   commands <folder>
#     Custom slash commands and skills: name, description.
use utf8;
use strict;
use warnings;
use JSON::PP;

my $J = JSON::PP->new->utf8->canonical;
my $S = JSON::PP->new->utf8->allow_nonref;
my $mode = shift @ARGV // '';
my $cfg = $ENV{CLAUDE_CONFIG_DIR} || "$ENV{HOME}/.claude";
my $TAIL = 3_000_000;

sub out { print $J->encode($_[0]), "\n"; }
sub cut { my ($t, $n) = @_; $t //= ''; $t = "$t"; return length($t) > $n ? substr($t, 0, $n) . "…" : $t; }
sub slugdir { my $c = shift // ''; (my $s = $c) =~ s/[^A-Za-z0-9]/-/g; return "$cfg/projects/$s"; }
sub jsonls {
  my $d = shift;
  opendir(my $h, $d) or return ();
  my @f = map { "$d/$_" } grep { /\.jsonl$/ } readdir($h);
  closedir $h;
  return sort { (stat($b))[9] <=> (stat($a))[9] } @f;
}

sub rtext {
  my $c = shift;
  return $c // '' unless ref $c;
  return '' unless ref $c eq 'ARRAY';
  return join("\n", map { ref $_ eq 'HASH' ? (($_->{type} // '') eq 'text' ? ($_->{text} // '') : ($_->{type} // '') eq 'image' ? '[image]' : '') : '' } @$c);
}

my %LONG = map { $_ => 1 } qw(old_string new_string content prompt command);
sub slim {
  my $i = shift;
  return {} unless ref $i eq 'HASH';
  my %o;
  for my $k (keys %$i) {
    my $v = $i->{$k};
    if (!ref $v) { $o{$k} = cut($v, $LONG{$k} ? 1500 : 300); }
    elsif ($k eq 'todos' && ref $v eq 'ARRAY') {
      my @t = grep { ref $_ eq 'HASH' } @$v;
      $o{todos} = [ map { { content => cut($_->{content}, 120), status => $_->{status} // '' } } @t[0 .. ($#t < 11 ? $#t : 11)] ];
    }
    elsif ($k eq 'edits' && ref $v eq 'ARRAY') {
      my @e = grep { ref $_ eq 'HASH' } @$v;
      $o{edits} = [ map { { old_string => cut($_->{old_string}, 1500), new_string => cut($_->{new_string}, 1500) } } @e[0 .. ($#e < 7 ? $#e : 7)] ];
    }
    elsif ($k eq 'questions' && ref $v eq 'ARRAY') { $o{questions} = scalar(@$v); }
  }
  return \%o;
}

sub event {
  my $l = shift;
  return unless $l =~ /^\{"parentUuid"/ || $l =~ /^\{"type":"(?:ai-title|permission-mode)"/;
  my $d = eval { $J->decode($l) };
  return unless ref $d eq 'HASH';
  my $t = $d->{type} // '';
  if ($t eq 'ai-title') { out({ k => 'title', text => cut($d->{aiTitle}, 120) }); return; }
  if ($t eq 'permission-mode') { out({ k => 'pmode', mode => $d->{permissionMode} // '' }); return; }
  return if $d->{isSidechain};
  my $ts = $d->{timestamp} // '';
  if ($t eq 'system') {
    out({ k => 'turn', ms => $d->{durationMs} // 0, ts => $ts }) if ($d->{subtype} // '') eq 'turn_duration';
    return;
  }
  my $m = $d->{message};
  return unless ref $m eq 'HASH';
  my $c = $m->{content};
  if ($t eq 'user') {
    return if $d->{isMeta};
    if (!ref $c) { out({ k => 'user', text => cut($c, 6000), ts => $ts }); return; }
    return unless ref $c eq 'ARRAY';
    # Pasted images belong to the message they came with: counted onto its
    # last text, not sent on as messages of their own.
    my (@said, $images);
    for my $p (@$c) {
      next unless ref $p eq 'HASH';
      my $pt = $p->{type} // '';
      if ($pt eq 'text') { push @said, { k => 'user', text => cut($p->{text}, 6000), ts => $ts }; }
      elsif ($pt eq 'image') { $images++; }
      elsif ($pt eq 'tool_result') {
        out({ k => 'result', id => $p->{tool_use_id} // '', error => ($p->{is_error} ? 1 : 0), text => cut(rtext($p->{content}), 1500) });
      }
    }
    if ($images) {
      push @said, { k => 'user', text => '', ts => $ts } unless @said;
      $said[-1]{images} = $images;
    }
    out($_) for @said;
    return;
  }
  if ($t eq 'assistant') {
    if ($m->{model} && $m->{model} ne '<synthetic>' && $m->{model} ne ($main::lastModel // '')) {
      $main::lastModel = $m->{model};
      out({ k => 'model', model => $m->{model} });
    }
    return unless ref $c eq 'ARRAY';
    for my $p (@$c) {
      next unless ref $p eq 'HASH';
      my $pt = $p->{type} // '';
      if ($pt eq 'text') { out({ k => 'text', text => cut($p->{text}, 12000), ts => $ts }) if ($p->{text} // '') =~ /\S/; }
      elsif ($pt eq 'tool_use') { out({ k => 'tool', id => $p->{id} // '', name => $p->{name} // '', input => slim($p->{input}), ts => $ts }); }
    }
  }
}

if ($mode eq 'read') {
  my ($sdir, $term, $cwd, $off, $last, $want, $shared) = @ARGV;
  my ($path, $via) = ('', '');
  if ($want) { ($path, $via) = ($want, 'picked') if -f $want; }
  else {
    if (open(my $p, '<', "$sdir/sessions/$term.txt")) {
      my $line = <$p>;
      close $p;
      if (defined $line) { chomp $line; ($path, $via) = ($line, 'pointer') if -f $line; }
    }
    # The folder's newest only when no other Claude agent works there: else it could be theirs.
    if (!$path && !$shared) { my @f = jsonls(slugdir($cwd)); ($path, $via) = ($f[0], 'newest') if @f; }
  }
  if (!$path) { out({ k => 'head', none => 1 }); exit 0; }
  $off = 0 if !$last || $last ne $path;
  open(my $fh, '<:raw', $path) or do { out({ k => 'head', none => 1 }); exit 0 };
  my $size = -s $fh;
  my $mtime = (stat($fh))[9];
  my $from = ($off // 0) + 0;
  my $reset = 0;
  if ($from <= 0 || $from > $size) { $from = $size > $TAIL ? $size - $TAIL : 0; $reset = 1; }
  my $buf = '';
  if ($size > $from) { seek($fh, $from, 0); read($fh, $buf, $size - $from); }
  close $fh;
  my $nl = rindex($buf, "\n");
  my $used = $nl >= 0 ? $nl + 1 : 0;
  my @lines = split /\n/, substr($buf, 0, $used);
  my $cut = ($reset && $from > 0) ? 1 : 0;
  shift @lines if $cut;
  out({ k => 'head', path => $path, via => $via, size => $size, mtime => $mtime, off => $from + $used, reset => $reset, cut => $cut });
  event($_) for @lines;
  exit 0;
}

if ($mode eq 'list') {
  my ($cwd) = @ARGV;
  my @f = jsonls(slugdir($cwd));
  splice(@f, 25) if @f > 25;
  for my $f (@f) {
    my $size = -s $f;
    my $title = '';
    if (open(my $h, '<:raw', $f)) {
      my $buf = '';
      seek($h, $size > 400_000 ? $size - 400_000 : 0, 0);
      read($h, $buf, 400_000);
      while ($buf =~ /"aiTitle":("(?:[^"\\]|\\.)*")/g) { $title = eval { $S->decode($1) } // $title; }
      if (!$title) {
        seek($h, 0, 0);
        read($h, $buf, 400_000);
        while ($buf =~ /"type":"user","message":\{"role":"user","content":("(?:[^"\\]|\\.)*")/g) {
          my $t = eval { $S->decode($1) } // '';
          next if $t =~ /^\s*</;
          $title = $t;
          last;
        }
      }
      close $h;
    }
    $title =~ s/\s+/ /g;
    out({ path => $f, mtime => (stat($f))[9], size => $size, title => cut($title, 100) });
  }
  exit 0;
}

if ($mode eq 'commands') {
  my ($cwd) = @ARGV;
  my %seen;
  my $desc = sub {
    my $file = shift;
    open(my $h, '<:encoding(UTF-8)', $file) or return '';
    my $n = 0;
    while (my $line = <$h>) {
      last if ++$n > 40;
      if ($line =~ /^description:\s*(.+?)\s*$/) {
        my $d = $1;
        # A YAML block (| or >): the indented lines under it.
        if ($d =~ /^[|>][-+]?$/) {
          $d = '';
          while (my $more = <$h>) { last unless $more =~ /^\s+\S/; $more =~ s/^\s+|\s+$//g; $d .= ($d ? ' ' : '') . $more; last if length($d) > 120; }
        }
        $d =~ s/^["']|["']$//g;
        close $h;
        return cut($d, 120);
      }
    }
    close $h;
    return '';
  };
  my $walk;
  $walk = sub {
    my ($dir, $prefix, $where) = @_;
    opendir(my $h, $dir) or return;
    for my $e (sort readdir($h)) {
      next if $e =~ /^\./;
      my $p = "$dir/$e";
      if (-d $p) { $walk->($p, "$prefix$e:", $where); }
      elsif ($e =~ /^(.+)\.md$/) {
        my $name = "$prefix$1";
        next if $seen{$name}++;
        out({ name => $name, desc => $desc->($p), where => $where });
      }
    }
    closedir $h;
  };
  my $skills = sub {
    my ($dir, $where) = @_;
    opendir(my $h, $dir) or return;
    for my $e (sort readdir($h)) {
      next if $e =~ /^\./ || !-f "$dir/$e/SKILL.md" || $seen{$e}++;
      out({ name => $e, desc => $desc->("$dir/$e/SKILL.md"), where => $where, skill => 1 });
    }
    closedir $h;
  };
  if ($cwd) { $walk->("$cwd/.claude/commands", '', 'project'); $skills->("$cwd/.claude/skills", 'project'); }
  $walk->("$cfg/commands", '', 'yours');
  $skills->("$cfg/skills", 'yours');
  exit 0;
}
